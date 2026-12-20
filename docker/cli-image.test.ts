import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { docker } from "./harness";

// The image a person builds for themselves, with `claude`, `codex` and `gh` added to the
// published one. We don't publish it. docs/cli-image.md describes it.

const workspaceVersion = readFileSync("Cargo.toml", "utf8").match(/\[workspace\.package\]\s+version = "([^"]+)"/)![1];
const dockerfile = existsSync("Dockerfile.cli") ? readFileSync("Dockerfile.cli", "utf8") : "";
const args = Object.fromEntries(
  [...dockerfile.matchAll(/^ARG\s+([A-Z0-9_]+)=(\S+)$/gm)].map(([, name, value]) => [name, value]),
);

describe("Dockerfile.cli", () => {
  it("starts from the published image of this version", () => {
    expect(args.REPOVAULT_IMAGE).toBe(`ghcr.io/seanrobertwright/repovault:${workspaceVersion}`);
    const bases = [...dockerfile.matchAll(/^FROM\s+(?:--platform=\S+\s+)?(\S+)/gm)].map(([, image]) => image);
    expect(bases.at(-1)).toBe("${REPOVAULT_IMAGE}");
    // The stage that downloads the programs is pinned by digest, like the app's.
    for (const image of bases.slice(0, -1)) expect(image).toMatch(/^[^@\s]+:[^@\s]+@sha256:[0-9a-f]{64}$/);
  });

  it("pins each program by version and by the checksum of each platform's download", () => {
    for (const program of ["CLAUDE", "CODEX", "GH"]) {
      expect(args[`${program}_VERSION`], program).toMatch(/^\d+\.\d+\.\d+$/);
      for (const platform of ["AMD64", "ARM64"]) {
        expect(args[`${program}_SHA256_${platform}`], `${program} ${platform}`).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });

  it("downloads each program from its maker, and checks it", () => {
    expect(dockerfile).toContain(
      "https://storage.googleapis.com/claude-code-dist-86c565f3-f756-42ad-8dfa-d59b1c096819/claude-code-releases/",
    );
    expect(dockerfile).toContain("https://github.com/openai/codex/releases/download/");
    expect(dockerfile).toContain("https://github.com/cli/cli/releases/download/");
    expect(dockerfile.match(/sha256sum -c/g)?.length).toBe(3);
    expect(dockerfile).not.toMatch(/\bagy\b|antigravity/i);
  });
});

const HOME = "/home/repovault";
const CLI_IMAGE = "repovault-cli:test";
const volumes: string[] = [];

/** A new volume for the home folder, like Compose's `claude_data`. */
function homeVolume() {
  const name = `repovault-cli-test-${randomUUID()}`;
  docker("volume", "create", name);
  volumes.push(name);
  return name;
}

/**
 * Runs `script` with `sh` in a new container of the CLI image, the way Compose runs the
 * app: as its user, with a read-only filesystem, a temporary `/tmp`, no capabilities and
 * no new privileges, and `home` mounted as the home folder. It has no network, so nothing
 * here reaches the programs' makers. `asRoot` runs it as root with `home` at `/root`, as
 * 1.x mounted it.
 */
function run(home: string, script: string, { asRoot = false } = {}) {
  const mountAt = asRoot ? "/root" : HOME;
  const result = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--read-only",
      "--tmpfs",
      "/tmp",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges:true",
      "--network",
      "none",
      ...(asRoot ? ["--user", "0:0", "--env", "HOME=/root"] : []),
      "--volume",
      `${home}:${mountAt}`,
      "--entrypoint",
      "sh",
      CLI_IMAGE,
      "-c",
      script,
    ],
    { encoding: "utf8" },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

// The commands RepoVault runs to ask whether each program is signed in. Each succeeds
// when it is (`sign_in_check` in crates/core/src/ai/cli/mod.rs).
const SIGN_IN_CHECKS = {
  claude: "claude auth status",
  codex: "codex login status",
  gh: "gh auth token",
};

/**
 * Signs each program in without the network: `codex` with an API key, `gh` with a token
 * in its own hosts file, and `claude` with a subscription sign-in in the file Claude Code
 * keeps it in on Linux. None of them is a real credential.
 */
const SIGN_IN = [
  "umask 077",
  "echo sk-only-for-tests | codex login --with-api-key",
  "gh config set -h github.com oauth_token gho_only_for_tests 2>/dev/null",
  "mkdir -p ~/.claude",
  `printf '%s' '${JSON.stringify({
    claudeAiOauth: {
      accessToken: "sk-ant-oat01-only-for-tests",
      refreshToken: "sk-ant-ort01-only-for-tests",
      // 2100-01-01, so it hasn't expired.
      expiresAt: 4102444800000,
      scopes: ["user:inference", "user:profile"],
      subscriptionType: "pro",
    },
  })}' > ~/.claude/.credentials.json`,
].join(" && ");

/** Checks that every program says it is signed in. */
function expectSignedIn(home: string) {
  for (const [program, check] of Object.entries(SIGN_IN_CHECKS)) {
    const answer = run(home, check);
    expect(answer.status, `${program}: ${answer.output}`).toBe(0);
  }
  expect(run(home, "gh auth token").output.trim()).toBe("gho_only_for_tests");
  expect(JSON.parse(run(home, "claude auth status").output)).toMatchObject({ loggedIn: true, configDirectory: `${HOME}/.claude` });
}

describe("the image built from Dockerfile.cli", () => {
  beforeAll(() => {
    execFileSync(
      "docker",
      ["build", "-f", "Dockerfile.cli", "--build-arg", `REPOVAULT_IMAGE=${inject("image")}`, "-t", CLI_IMAGE, "."],
      { stdio: "inherit" },
    );
  }, 900_000);

  afterAll(() => {
    for (const name of volumes.splice(0)) spawnSync("docker", ["volume", "rm", "--force", name]);
  });

  it("starts each program as the app's user, on a read-only filesystem", () => {
    const home = homeVolume();
    const started = run(home, "id -u && claude --version && codex --version && gh --version");
    expect(started.status, started.output).toBe(0);
    const [user, claude, codex, gh] = started.output.trim().split("\n");
    expect(user).toBe("10001");
    expect(claude).toBe(`${args.CLAUDE_VERSION} (Claude Code)`);
    expect(codex).toBe(`codex-cli ${args.CODEX_VERSION}`);
    expect(gh).toMatch(new RegExp(`^gh version ${args.GH_VERSION.replaceAll(".", "\\.")} `));
    // Each answers RepoVault's question, and isn't signed in yet.
    for (const [program, check] of Object.entries(SIGN_IN_CHECKS)) {
      const answer = run(home, check);
      expect(answer.status, `${program}: ${answer.output}`).toBe(1);
    }
    expect(run(home, "command -v agy").status).not.toBe(0);
  });

  it("keeps each program's sign-in in the home volume across restarts", () => {
    const home = homeVolume();
    const signedIn = run(home, SIGN_IN);
    expect(signedIn.status, signedIn.output).toBe(0);
    // Each check runs in a new container on the same volume.
    expectSignedIn(home);
  });

  it("keeps sign-ins that 1.x saved under /root, once Compose has given them to the app's user", () => {
    const home = homeVolume();
    // 1.x ran the programs as root, with this volume as root's home.
    const saved = run(home, SIGN_IN, { asRoot: true });
    expect(saved.status, saved.output).toBe(0);
    expect(run(home, "stat -c %u ~/.codex/auth.json ~/.config/gh/hosts.yml ~/.claude", { asRoot: true }).output).toBe(
      "0\n0\n0\n",
    );
    // What Compose's volume-owner service runs before the app starts.
    const owned = spawnSync(
      "docker",
      [
        ...["run", "--rm", "--user", "0:0", "--read-only", "--network", "none", "--cap-drop", "ALL"],
        ...["--cap-add", "CHOWN", "--cap-add", "DAC_OVERRIDE", "--cap-add", "DAC_READ_SEARCH", "--cap-add", "FOWNER"],
        ...["--volume", `${home}:${HOME}`, "--entrypoint", "chown", CLI_IMAGE, "-R", "10001:10001", HOME],
      ],
      { encoding: "utf8" },
    );
    expect(owned.status, owned.stderr).toBe(0);
    expectSignedIn(home);
  });
});
