import { isAbsolute } from "node:path";

/** Which server to test, from the environment. */
export type Options =
  /** Start the Rust server, after building it unless `skipBuild` is set. */
  | { external: null; skipBuild: boolean }
  /** Use a server that is already running. */
  | {
      external: {
        baseUrl: string;
        databaseUrl: string;
        upstreamPort: number;
        /** The server's home folder, where the cases put the skills they scan. */
        homeDir?: string;
      };
    };

export function parseOptions(env: Record<string, string | undefined>): Options {
  if (env.CONTRACT_BACKEND !== undefined) {
    throw new Error("CONTRACT_BACKEND is gone: the suite tests the Rust server, the only backend. Unset it.");
  }

  const skipBuild = env.CONTRACT_SKIP_BUILD;
  if (skipBuild !== undefined && skipBuild !== "1") {
    throw new Error(`CONTRACT_SKIP_BUILD must be "1" or not set, not "${skipBuild}".`);
  }

  const { CONTRACT_BASE_URL: base, CONTRACT_DATABASE_URL: database, CONTRACT_UPSTREAM_PORT: port } = env;
  if (base === undefined && database === undefined && port === undefined) {
    return { external: null, skipBuild: skipBuild === "1" };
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
  const home = env.CONTRACT_HOME_DIR;
  if (home !== undefined && !isAbsolute(home)) {
    throw new Error("CONTRACT_HOME_DIR must be the full path of the running server's home folder.");
  }
  return {
    external: {
      baseUrl: new URL(base).origin,
      databaseUrl: database,
      upstreamPort,
      ...(home !== undefined && { homeDir: home }),
    },
  };
}
