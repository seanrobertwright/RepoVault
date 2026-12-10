import type { TestProject } from "vitest/node";
import { startNext } from "./next-backend";
import { parseOptions } from "./options";
import { startUpstream, upstreamClient } from "./upstream";

declare module "vitest" {
  export interface ProvidedContext {
    contract: {
      backend: "next" | "rust";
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
  const { backend, external } = parseOptions(process.env);
  const upstream = await startUpstream(external?.upstreamPort);
  const server = external ? { ...external, stop: async () => {} } : await startNext(upstream.url);

  project.provide("contract", {
    backend,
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
