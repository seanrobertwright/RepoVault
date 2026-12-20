// @vitest-environment node
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/cli-image/update-versions.mjs");
const dir = mkdtempSync(join(tmpdir(), "cli-versions-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const sum = (digit: string) => digit.repeat(64);

/** What each maker publishes, by path. Anything else is an unexpected call. */
let routes: Record<string, unknown> = {};
const requests: Array<{ path: string; headers: IncomingHttpHeaders }> = [];
let server: Server;
let origin = "";

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? "";
    requests.push({ path, headers: request.headers });
    if (!Object.hasOwn(routes, path)) {
      response.writeHead(404).end("unexpected call");
      return;
    }
    const body = routes[path];
    response.writeHead(200).end(typeof body === "string" ? body : JSON.stringify(body));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((done) => server.close(done)));
afterEach(() => {
  requests.length = 0;
});

/** The releases of the three programs as their makers would list them. */
function published({ claudeArm64 = sum("2") } = {}) {
  routes = {
    "/claude/stable": "2.2.0\n",
    "/claude/2.2.0/manifest.json": {
      version: "2.2.0",
      platforms: {
        "darwin-arm64": { checksum: sum("0") },
        "linux-x64": { checksum: sum("1") },
        "linux-arm64": { checksum: claudeArm64 },
        "linux-x64-musl": { checksum: sum("9") },
      },
    },
    "/api/repos/openai/codex/releases/latest": {
      tag_name: "rust-v0.200.1",
      assets: [
        { name: "codex-x86_64-unknown-linux-musl.tar.gz", digest: `sha256:${sum("3")}` },
        { name: "codex-aarch64-unknown-linux-musl.tar.gz", digest: `sha256:${sum("4")}` },
        { name: "codex-app-server-x86_64-unknown-linux-musl.tar.gz", digest: `sha256:${sum("8")}` },
      ],
    },
    "/api/repos/cli/cli/releases/latest": {
      tag_name: "v2.110.0",
      assets: [
        { name: "gh_2.110.0_linux_amd64.tar.gz", digest: `sha256:${sum("5")}` },
        { name: "gh_2.110.0_linux_arm64.tar.gz", digest: `sha256:${sum("6")}` },
        { name: "gh_2.110.0_linux_amd64.deb", digest: `sha256:${sum("7")}` },
      ],
    },
  };
}

/** Runs the script on a copy of Dockerfile.cli, and returns what it printed and wrote. */
async function update(env: Record<string, string> = {}) {
  const file = join(dir, `Dockerfile-${Math.floor(performance.now())}`);
  copyFileSync("Dockerfile.cli", file);
  const child = spawn(process.execPath, [SCRIPT, file], {
    env: {
      PATH: process.env.PATH,
      CLI_VERSIONS_CLAUDE_URL: `${origin}/claude`,
      CLI_VERSIONS_GITHUB_API_URL: `${origin}/api`,
      ...env,
    },
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const status = await new Promise<number | null>((done) => child.on("close", done));
  return { status, output, dockerfile: readFileSync(file, "utf8") };
}

const arg = (dockerfile: string, name: string) => new RegExp(`^ARG ${name}=(\\S+)$`, "m").exec(dockerfile)?.[1];

describe("update-versions.mjs", () => {
  it("pins the latest release of each program, with the checksum of each platform's download", async () => {
    published();
    const { status, output, dockerfile } = await update();
    expect(status, output).toBe(0);
    expect(
      Object.fromEntries(
        ["CLAUDE", "CODEX", "GH"].flatMap((program) =>
          ["VERSION", "SHA256_AMD64", "SHA256_ARM64"].map((field) => [
            `${program}_${field}`,
            arg(dockerfile, `${program}_${field}`),
          ]),
        ),
      ),
    ).toEqual({
      CLAUDE_VERSION: "2.2.0",
      CLAUDE_SHA256_AMD64: sum("1"),
      CLAUDE_SHA256_ARM64: sum("2"),
      CODEX_VERSION: "0.200.1",
      CODEX_SHA256_AMD64: sum("3"),
      CODEX_SHA256_ARM64: sum("4"),
      GH_VERSION: "2.110.0",
      GH_SHA256_AMD64: sum("5"),
      GH_SHA256_ARM64: sum("6"),
    });
    // Everything else stays as it was.
    const others = (text: string) => text.split(/\r?\n/).filter((line) => !/^ARG (CLAUDE|CODEX|GH)_/.test(line));
    expect(others(dockerfile)).toEqual(others(readFileSync("Dockerfile.cli", "utf8")));
    // A line per program, for the pull request.
    const before = readFileSync("Dockerfile.cli", "utf8");
    expect(output).toContain(`claude ${arg(before, "CLAUDE_VERSION")} → 2.2.0`);
    expect(output).toContain(`codex ${arg(before, "CODEX_VERSION")} → 0.200.1`);
    expect(output).toContain(`gh ${arg(before, "GH_VERSION")} → 2.110.0`);
  });

  it("stops without changing the file when a maker's answer is missing a checksum", async () => {
    published({ claudeArm64: "not-a-checksum" });
    const { status, output, dockerfile } = await update();
    expect(status).toBe(1);
    expect(output).toMatch(/claude.*linux-arm64/);
    expect(dockerfile).toBe(readFileSync("Dockerfile.cli", "utf8"));
  });

  it("sends a GitHub token only to GitHub's API", async () => {
    published();
    const { status, output } = await update({ GITHUB_TOKEN: "only-for-tests" });
    expect(status, output).toBe(0);
    for (const { path, headers } of requests) {
      expect(headers.authorization, path).toBe(path.startsWith("/api/") ? "Bearer only-for-tests" : undefined);
    }
  });
});
