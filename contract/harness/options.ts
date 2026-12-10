/** Which backend to test, from the environment. */
export type Options =
  /** Build and start the Next.js app. */
  | { backend: "next"; external: null }
  /** Use a server that is already running. */
  | {
      backend: "next" | "rust";
      external: { baseUrl: string; databaseUrl: string; upstreamPort: number };
    };

export function parseOptions(env: Record<string, string | undefined>): Options {
  const backend = env.CONTRACT_BACKEND ?? "next";
  if (backend !== "next" && backend !== "rust") {
    throw new Error(`CONTRACT_BACKEND must be "next" or "rust", not "${backend}".`);
  }

  const { CONTRACT_BASE_URL: base, CONTRACT_DATABASE_URL: database, CONTRACT_UPSTREAM_PORT: port } = env;
  if (base === undefined && database === undefined && port === undefined) {
    if (backend !== "next") throw new Error("Only Next.js can be started by the suite. Set CONTRACT_BASE_URL.");
    return { backend, external: null };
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
  return { backend, external: { baseUrl: new URL(base).origin, databaseUrl: database, upstreamPort } };
}
