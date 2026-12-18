import { isAbsolute } from "node:path";

export type Backend = "next" | "rust";

/** Which backend to test, from the environment. */
export type Options =
  /** Start both backends, after building them unless `skipBuild` is set. */
  | { backend: "next"; external: null; skipBuild: boolean }
  /** Use a server that is already running, and a Rust one for the routes it owns if given. */
  | {
      backend: Backend;
      external: {
        baseUrl: string;
        rustUrl?: string;
        databaseUrl: string;
        upstreamPort: number;
        /** The server's home folder, where the cases put the skills they scan. */
        homeDir?: string;
      };
    };

export function parseOptions(env: Record<string, string | undefined>): Options {
  const backend = env.CONTRACT_BACKEND ?? "next";
  if (backend !== "next" && backend !== "rust") {
    throw new Error(`CONTRACT_BACKEND must be "next" or "rust", not "${backend}".`);
  }

  const skipBuild = env.CONTRACT_SKIP_BUILD;
  if (skipBuild !== undefined && skipBuild !== "1") {
    throw new Error(`CONTRACT_SKIP_BUILD must be "1" or not set, not "${skipBuild}".`);
  }

  const { CONTRACT_BASE_URL: base, CONTRACT_DATABASE_URL: database, CONTRACT_UPSTREAM_PORT: port } = env;
  if (base === undefined && database === undefined && port === undefined) {
    if (backend !== "next") throw new Error("Only Next.js can be started by the suite. Set CONTRACT_BASE_URL.");
    return { backend, external: null, skipBuild: skipBuild === "1" };
  }

  if (!base || !/^https?:/.test(base) || !URL.canParse(base)) {
    throw new Error("CONTRACT_BASE_URL must be the http(s) address of the running server.");
  }
  if (!database || !/^file:./.test(database)) {
    throw new Error("CONTRACT_DATABASE_URL must be the server's database, for example file:/tmp/contract.db.");
  }
  const upstreamPort = /^\d+$/.test(port ?? "") ? Number(port) : 0;
  if (upstreamPort < 1 || upstreamPort > 65535) {
    throw new Error("CONTRACT_UPSTREAM_PORT must be the port where the server expects the fake upstream server.");
  }
  const rust = env.CONTRACT_RUST_URL;
  if (rust !== undefined && (!/^https?:/.test(rust) || !URL.canParse(rust))) {
    throw new Error("CONTRACT_RUST_URL must be the http(s) address of the running Rust server.");
  }
  const home = env.CONTRACT_HOME_DIR;
  if (home !== undefined && !isAbsolute(home)) {
    throw new Error("CONTRACT_HOME_DIR must be the full path of the running server's home folder.");
  }
  return {
    backend,
    external: {
      baseUrl: new URL(base).origin,
      ...(rust !== undefined && { rustUrl: new URL(rust).origin }),
      databaseUrl: database,
      upstreamPort,
      ...(home !== undefined && { homeDir: home }),
    },
  };
}
