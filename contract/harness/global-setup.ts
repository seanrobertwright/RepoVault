import type { TestProject } from "vitest/node";
import type { Owner } from "./backends";
import { buildNext, createDataDir, createHomeDir, startNext } from "./next-backend";
import { type Backend, parseOptions } from "./options";
import { startRust } from "./rust-backend";
import { startUpstream, upstreamClient } from "./upstream";

declare module "vitest" {
  export interface ProvidedContext {
    contract: {
      backend: Backend;
      /** The address of each backend. backends.json says which one owns a route. */
      servers: Record<Owner, string>;
      databaseUrl: string;
      upstreamUrl: string;
      /** The servers' home folder, or null when the suite doesn't know it. */
      homeDir: string | null;
      /** Whether the run got the flag that records golden files. */
      update: boolean;
    };
  }
}

/** Starts both backends on one database, unless a server is already running. */
async function startBackends(upstreamUrl: string, skipBuild: boolean) {
  const data = createDataDir();
  const home = createHomeDir();
  if (!skipBuild) buildNext();
  // The Rust server brings the database up to date, so it starts first.
  const rust = await startRust(data.dir, upstreamUrl, { skipBuild, homeDir: home.dir });
  const next = await startNext(upstreamUrl, data.databaseUrl, home.dir).catch(async (error: unknown) => {
    await rust.stop();
    throw error;
  });
  return {
    servers: { next: next.baseUrl, rust: rust.baseUrl },
    databaseUrl: data.databaseUrl,
    homeDir: home.dir,
    stop: async () => {
      await Promise.all([next.stop(), rust.stop()]);
      data.remove();
      home.remove();
    },
  };
}

/** Starts the fake upstream server, then the backends unless one is already running. */
export default async function setup(project: TestProject) {
  const options = parseOptions(process.env);
  const upstream = await startUpstream(options.external?.upstreamPort);
  const running = options.external
    ? {
        servers: {
          next: options.external.baseUrl,
          rust: options.external.rustUrl ?? options.external.baseUrl,
        },
        databaseUrl: options.external.databaseUrl,
        homeDir: options.external.homeDir ?? null,
        stop: async () => {},
      }
    : await startBackends(upstream.url, options.skipBuild);

  project.provide("contract", {
    backend: options.backend,
    servers: running.servers,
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
