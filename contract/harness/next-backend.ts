import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** What the server printed, for finding out why a case got a 500. Git ignores it. */
const LOG = resolve("contract/server.log");

const inNodeModules = (path: string) => resolve("node_modules", path);

/** Every variable the app documents, left empty. The build copies a developer's own settings
 * next to the server, and a variable that is already set wins over those. */
function emptySettings(): Record<string, string> {
  const names = readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm);
  return Object.fromEntries([...names].map(([, name]) => [name, ""]));
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

/**
 * Builds the app unless `skipBuild` is set, then starts the server that the Docker
 * image runs, on a new database in the OS temp folder and with the fake upstream server as its internet.
 */
export async function startNext(upstreamUrl: string, { skipBuild }: { skipBuild: boolean }) {
  const dir = mkdtempSync(join(tmpdir(), "repovault-contract-"));
  const databaseUrl = `file:${join(dir, "contract.db").replaceAll("\\", "/")}`;
  const env = { ...process.env, NODE_ENV: "production" as const, NEXT_TELEMETRY_DISABLED: "1" };

  execFileSync(process.execPath, [inNodeModules("prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
  if (!skipBuild) {
    console.log("[contract] Building the app");
    // The two steps of `npm run build`. The server also serves the UI.
    for (const tool of ["vite/bin/vite.js", "next/dist/bin/next"]) {
      execFileSync(process.execPath, [inNodeModules(tool), "build"], { env, stdio: "pipe" });
    }
  }

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const log = openSync(LOG, "w");
  const server = spawn(
    process.execPath,
    [
      "--import",
      pathToFileURL(resolve("contract/harness/preload.mjs")).href,
      resolve(".next/standalone/server.js"),
    ],
    {
      env: {
        ...env,
        ...emptySettings(),
        PORT: String(port),
        HOSTNAME: "127.0.0.1",
        DATABASE_URL: databaseUrl,
        NEXTAUTH_URL: baseUrl,
        AUTH_SECRET: "contract-suite",
        NEXTAUTH_SECRET: "contract-suite",
        AUTH_TRUST_HOST: "true",
        ANTHROPIC_API_KEY: "",
        OPENAI_API_KEY: "",
        GOOGLE_GENERATIVE_AI_API_KEY: "",
        CONTRACT_UPSTREAM_URL: upstreamUrl,
      },
      stdio: ["ignore", log, log],
    },
  );
  closeSync(log);

  async function stop() {
    if (server.exitCode === null) {
      const exited = new Promise((done) => server.once("exit", done));
      server.kill();
      await exited;
    }
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold the file open briefly. A leftover temp folder isn't a failure.
      console.warn(`[contract] Could not remove ${dir}:`, error);
    }
  }

  const deadline = Date.now() + 60_000;
  while (!(await fetch(baseUrl, { redirect: "manual" }).catch(() => null))) {
    if (server.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The Next.js server didn't start:\n${readFileSync(LOG, "utf8")}`);
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return { baseUrl, databaseUrl, stop };
}
