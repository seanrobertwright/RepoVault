import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestProject } from "vitest/node";
import { parseOptions } from "./options";
import { startRust } from "./rust-backend";
import { startUpstream, upstreamClient } from "./upstream";

declare module "vitest" {
  export interface ProvidedContext {
    contract: {
      /** The address of the server under test. */
      baseUrl: string;
      databaseUrl: string;
      upstreamUrl: string;
      /** The server's home folder, or null when the suite doesn't know it. */
      homeDir: string | null;
      /** Whether the run got the flag that records golden files. */
      update: boolean;
    };
  }
}

/** A folder in the OS temp folder, and a way to remove it. */
function tempFolder(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const remove = () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold the file open briefly. A leftover temp folder isn't a failure.
      console.warn(`[contract] Could not remove ${dir}:`, error);
    }
  };
  return { dir, remove };
}

/** Builds the UI into dist/, which the server serves. */
function buildUi() {
  console.log("[contract] Building the UI");
  execFileSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], { stdio: "pipe" });
}

/**
 * Builds the UI unless `skipBuild` is set, then starts the Rust server on an empty data
 * folder, where it makes the database. The local skills scan reads its home folder, and
 * each case puts there the files it needs.
 */
async function startServer(upstreamUrl: string, skipBuild: boolean) {
  if (!skipBuild) buildUi();
  const data = tempFolder("repovault-contract-");
  const home = tempFolder("repovault-contract-home-");
  const rust = await startRust(data.dir, upstreamUrl, { skipBuild, homeDir: home.dir });
  return {
    baseUrl: rust.baseUrl,
    databaseUrl: `file:${join(data.dir, "dev.db").replaceAll("\\", "/")}`,
    homeDir: home.dir,
    stop: async () => {
      await rust.stop();
      data.remove();
      home.remove();
    },
  };
}

/** Starts the fake upstream server, then the Rust server unless one is already running. */
export default async function setup(project: TestProject) {
  const options = parseOptions(process.env);
  const upstream = await startUpstream(options.external?.upstreamPort);
  const running = options.external
    ? {
        baseUrl: options.external.baseUrl,
        databaseUrl: options.external.databaseUrl,
        homeDir: options.external.homeDir ?? null,
        stop: async () => {},
      }
    : await startServer(upstream.url, options.skipBuild);

  project.provide("contract", {
    baseUrl: running.baseUrl,
    databaseUrl: running.databaseUrl,
    upstreamUrl: upstream.url,
    homeDir: running.homeDir,
    update: project.globalConfig.snapshotOptions.updateSnapshot === "all",
  });

  return async () => {
    // Work that outlives its case can still call out after the last one.
    const late = (await upstreamClient(upstream.url).takeRequests()).filter(({ expected }) => !expected);
    await running.stop();
    await upstream.close();
    if (late.length > 0) {
      throw new Error(`Unexpected upstream requests after the last case: ${JSON.stringify(late)}`);
    }
  };
}
