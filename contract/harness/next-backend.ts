import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { OLD_AI_ENCRYPTION_KEY } from "./ai-keys";
import { freePort, homeEnv } from "./rust-backend";

/** What the server printed, for finding out why a case got a 500. Git ignores it. */
const LOG = resolve("contract/server.log");

const inNodeModules = (path: string) => resolve("node_modules", path);

const ENV = { ...process.env, NODE_ENV: "production" as const, NEXT_TELEMETRY_DISABLED: "1" };

/** Every variable the app documents, left empty. The build copies a developer's own settings
 * next to the server, and a variable that is already set wins over those. */
function emptySettings(): Record<string, string> {
  const names = readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm);
  return Object.fromEntries([...names].map(([, name]) => [name, ""]));
}

/**
 * Makes a data folder in the OS temp folder with a database that the Prisma migrations
 * made, as the last Node release left it. The Rust server adopts it when it starts.
 */
export function createDataDir() {
  const dir = mkdtempSync(join(tmpdir(), "repovault-contract-"));
  const databaseUrl = `file:${join(dir, "dev.db").replaceAll("\\", "/")}`;
  execFileSync(process.execPath, [inNodeModules("prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...ENV, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
  const remove = () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold the file open briefly. A leftover temp folder isn't a failure.
      console.warn(`[contract] Could not remove ${dir}:`, error);
    }
  };
  return { dir, databaseUrl, remove };
}

/**
 * Makes a home folder for the servers in the OS temp folder. The local skills scan reads
 * it, and each case puts there the files it needs.
 */
export function createHomeDir() {
  const dir = mkdtempSync(join(tmpdir(), "repovault-contract-home-"));
  const remove = () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn(`[contract] Could not remove ${dir}:`, error);
    }
  };
  return { dir, remove };
}

/** Builds the UI and the Next.js app, the two steps of `npm run build`. */
export function buildNext() {
  console.log("[contract] Building the app");
  for (const tool of ["vite/bin/vite.js", "next/dist/bin/next"]) {
    execFileSync(process.execPath, [inNodeModules(tool), "build"], { env: ENV, stdio: "pipe" });
  }
}

/**
 * Starts the server that the last Node image ran, on the database, with the fake
 * upstream server as its internet.
 */
export async function startNext(upstreamUrl: string, databaseUrl: string, homeDir: string) {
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
        ...ENV,
        ...emptySettings(),
        PORT: String(port),
        HOSTNAME: "127.0.0.1",
        // The origin that requests which change something must come from (src/proxy.ts).
        REPOVAULT_PUBLIC_URL: baseUrl,
        DATABASE_URL: databaseUrl,
        AI_ENCRYPTION_KEY: OLD_AI_ENCRYPTION_KEY,
        ANTHROPIC_API_KEY: "",
        OPENAI_API_KEY: "",
        GOOGLE_GENERATIVE_AI_API_KEY: "",
        CONTRACT_UPSTREAM_URL: upstreamUrl,
        ...homeEnv(homeDir),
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
  }

  const deadline = Date.now() + 60_000;
  while (!(await fetch(baseUrl, { redirect: "manual" }).catch(() => null))) {
    if (server.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The Next.js server didn't start:\n${readFileSync(LOG, "utf8")}`);
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return { baseUrl, stop };
}
