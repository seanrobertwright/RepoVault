import { PrismaClient } from "@/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { createClient, type Client as LibSqlClient } from "@libsql/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  libsql: LibSqlClient | undefined;
  pragmasApplied: Promise<void> | undefined;
};

/**
 * Apply SQLite PRAGMAs on every Prisma client boot (DATA-03):
 *   - journal_mode=WAL      — persistent (stored in DB header); shared across connections
 *   - synchronous=NORMAL    — per-connection soft-tuning, safe with WAL
 *   - busy_timeout=5000     — per-connection; 5s wait before SQLITE_BUSY
 *
 * Strategy:
 *   1. journal_mode is persisted in the DB header, so setting it once on a
 *      sibling libsql client is sufficient for all future connections.
 *   2. synchronous and busy_timeout must be set on the SAME connection that
 *      Prisma queries through, so we issue them via prisma.$executeRawUnsafe
 *      after construction. libsql does not let us pin the adapter to a single
 *      connection, but each libsql adapter call currently opens one shared
 *      connection per client in local-file mode (see RESEARCH.md §Pattern 1).
 *
 * PRAGMAs are idempotent. journal_mode=WAL cannot run inside a transaction, so
 * we cannot use `batch("deferred")` — each PRAGMA is issued as a standalone
 * statement. See RESEARCH.md §Pitfall 3 (libsql PRAGMA support).
 */
async function ensurePersistentPragmas(client: LibSqlClient): Promise<void> {
  // journal_mode=WAL persists in the DB header — one-shot on a sibling client
  // is enough to cover every future Prisma connection to the same file.
  await client.execute("PRAGMA journal_mode = WAL;");
}

async function ensureSessionPragmas(client: PrismaClient): Promise<void> {
  // synchronous and busy_timeout are per-connection; issue them through the
  // same Prisma client the rest of the app queries with.
  await client.$executeRawUnsafe("PRAGMA synchronous = NORMAL;");
  await client.$executeRawUnsafe("PRAGMA busy_timeout = 5000;");
}

function createPrismaClient() {
  const url = process.env.DATABASE_URL!;
  const libsqlClient = globalForPrisma.libsql ?? createClient({ url });
  if (process.env.NODE_ENV !== "production") globalForPrisma.libsql = libsqlClient;
  const adapter = new PrismaLibSql({ url });
  const client = new PrismaClient({ adapter });
  // Fire-and-forget — callers issuing queries immediately after client boot
  // will serialize behind these statements on the same libsql connection.
  globalForPrisma.pragmasApplied = (async () => {
    await ensurePersistentPragmas(libsqlClient);
    await ensureSessionPragmas(client);
  })();
  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/**
 * Exposed for tests / boot scripts that need to await pragma application
 * before issuing their first query. Resolves to undefined if the shared
 * Prisma instance was already initialized before this module loaded.
 */
export const pragmasApplied: Promise<void> =
  globalForPrisma.pragmasApplied ?? Promise.resolve();
