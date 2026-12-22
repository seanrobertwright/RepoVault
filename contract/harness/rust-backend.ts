import { execFileSync, spawn } from "node:child_process";
import { closeSync, openSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";

/** What the Rust server printed. Git ignores it. */
const LOG = resolve("contract/rust-server.log");

/** The installation's key. The suite signs sign-in state cookies with keys made from it. */
export const MASTER_KEY = "c0ffee5ac0ffee5ac0ffee5ac0ffee5ac0ffee5ac0ffee5ac0ffee5ac0ffee5a"; // gitleaks:allow

/** The SearXNG address the server's environment sets, as an instance setting. */
export const SEARXNG_URL = "http://searxng.contract.test:8080";
/** The OpenRouter key the server offers everyone, from `OPENROUTER_API_KEY`. */
export const DEFAULT_OPENROUTER_KEY = "default-openrouter-key";

/** The GitHub OAuth App the server is set up with. */
export const GITHUB_CLIENT_ID = "contract-client";

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

/** The variables that name the home folder: `HOME` on Linux and `USERPROFILE` on Windows. */
export const homeEnv = (homeDir: string) => ({ HOME: homeDir, USERPROFILE: homeDir });

/** The environment without the settings the server reads, so a developer's own don't reach it. */
export function withoutSettings(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const read =
    /^(REPOVAULT_|GITHUB_|LANGFUSE_|NEXTAUTH_URL$|AUTH_ALLOWED_GITHUB_LOGINS$|AI_ENCRYPTION_KEY$|LOG_LEVEL$|SEARXNG_URL$|DEPLOYMENT_MODE$|ANTHROPIC_API_KEY$|OPENAI_API_KEY$|OPENROUTER_API_KEY$|GEMINI_API_KEY$|GOOGLE_GENERATIVE_AI_API_KEY$)/i;
  const left = { ...env };
  for (const name of Object.keys(left)) if (read.test(name)) delete left[name];
  return left;
}

const binary = resolve("target/debug", process.platform === "win32" ? "repovault.exe" : "repovault");

/**
 * Builds the Rust server unless `skipBuild` is set, then starts it on the data folder,
 * which holds the database as `dev.db`, with `homeDir` as its home folder. It brings the database up to date before it
 * answers, so start it before anything else opens the database.
 */
export async function startRust(
  dataDir: string,
  upstreamUrl: string,
  { skipBuild, homeDir }: { skipBuild: boolean; homeDir: string },
) {
  return spawnRust(
    (baseUrl, port) => ({
      ...withoutSettings(process.env),
      REPOVAULT_DATA_DIR: dataDir,
      REPOVAULT_UI_DIR: resolve("dist"),
      REPOVAULT_BIND_ADDRESS: "127.0.0.1",
      REPOVAULT_PORT: String(port),
      REPOVAULT_PUBLIC_URL: baseUrl,
      REPOVAULT_MASTER_KEY: MASTER_KEY,
      REPOVAULT_TEST_UPSTREAM_URL: upstreamUrl,
      GITHUB_CLIENT_ID,
      GITHUB_CLIENT_SECRET: "contract-password",
      // Wins over a saved value, which the instance settings cases show.
      SEARXNG_URL,
      LOG_LEVEL: "debug",
      // A key for everyone who has none of their own.
      OPENROUTER_API_KEY: DEFAULT_OPENROUTER_KEY,
      ...homeEnv(homeDir),
    }),
    { skipBuild, log: LOG },
  );
}

/**
 * Builds the Rust server unless `skipBuild` is set, then starts it on a free port of
 * 127.0.0.1, with the environment that `env` makes from its address and port, and waits
 * until `/healthz` answers. What the server prints goes to the file `log`.
 */
export async function spawnRust(
  env: (baseUrl: string, port: number) => NodeJS.ProcessEnv,
  { skipBuild, log: logFile }: { skipBuild: boolean; log: string },
) {
  if (!skipBuild) {
    console.log("[contract] Building the Rust server");
    execFileSync("cargo", ["build", "--package", "repovault-server", "--locked"], { stdio: "pipe" });
  }
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const log = openSync(logFile, "w");
  const server = spawn(binary, [], { env: env(baseUrl, port), stdio: ["ignore", log, log] });
  closeSync(log);

  async function stop() {
    if (server.exitCode === null) {
      const exited = new Promise((done) => server.once("exit", done));
      server.kill();
      await exited;
    }
  }

  const deadline = Date.now() + 60_000;
  while (!(await fetch(`${baseUrl}/healthz`).then((response) => response.ok).catch(() => false))) {
    if (server.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The Rust server didn't start:\n${readFileSync(logFile, "utf8")}`);
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return { baseUrl, stop };
}
