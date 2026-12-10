import type { TestProject } from "vitest/node";
import { startNext } from "./next-backend";
import { type Backend, parseOptions } from "./options";
import { startUpstream, upstreamClient } from "./upstream";

declare module "vitest" {
  export interface ProvidedContext {
    contract: {
      backend: Backend;
      baseUrl: string;
      databaseUrl: string;
      upstreamUrl: string;
      /** Whether the run got the flag that records golden files. */
      update: boolean;
    };
  }
}

/** Starts the fake upstream server, then the backend unless one is already running. */
export default async function setup(project: TestProject) {
  const options = parseOptions(process.env);
  const upstream = await startUpstream(options.external?.upstreamPort);
  const server = options.external
    ? { ...options.external, stop: async () => {} }
    : await startNext(upstream.url, options);

  project.provide("contract", {
    backend: options.backend,
    baseUrl: server.baseUrl,
    databaseUrl: server.databaseUrl,
    upstreamUrl: upstream.url,
    update: project.globalConfig.snapshotOptions.updateSnapshot === "all",
  });

  return async () => {
    // Work that outlives its case can still call out after the last one.
    const late = (await upstreamClient(upstream.url).takeRequests()).filter(({ expected }) => !expected);
    await server.stop();
    await upstream.close();
    if (late.length > 0) {
      throw new Error(`Unexpected upstream requests after the last case: ${JSON.stringify(late)}`);
    }
  };
}
