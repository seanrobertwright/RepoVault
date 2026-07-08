/**
 * Single-flight classifier lock (COST-01).
 *
 * Enforces "at most one active runClassifier per repo" via an application-level
 * preflight inside an interactive `$transaction(async tx => ...)`, mirroring
 * acquireSyncLock in src/lib/graph/sync/lock.ts. The sync auto-trigger
 * (sync/index.ts) and a manual POST /api/classify/repo/[owner]/[name] can race
 * on the same repo; without this guard each pending commit would be submitted
 * to Anthropic twice → ~2x spend, inflated daily cap, double AIUsage rows.
 *
 * DB-backed (dedicated ClassifierLock table) — NOT in-memory — so it survives a
 * process restart and holds across the Next.js server process + worker thread
 * (both share the same Prisma client / libsql connection). Prisma SQLite has no
 * partial unique indexes, so we do a `findUnique` preflight then `create`
 * atomically inside the transaction.
 *
 * Self-heal: a run that crashes without hitting its `finally` would otherwise
 * leave the lock row forever. A stale-lock sweep at the top of every acquire
 * deletes rows older than CLASSIFIER_LOCK_STALE_MS, so a crashed run self-heals
 * within the same window as the watchdog cutoff (65 min) — the next legitimate
 * run reclaims the lock.
 */
import { prisma } from "@/lib/prisma";

// Matches the watchdog cutoff (see classifier/watchdog.ts WATCHDOG_STALE_MS):
// a crashed run's lock self-heals within the same window the watchdog uses to
// reclaim its stuck classifying rows, so recovery is coherent across both.
export const CLASSIFIER_LOCK_STALE_MS = 65 * 60 * 1000;

/**
 * Try to acquire the single-flight lock for a repo.
 * Returns true if acquired (caller proceeds), false if another run holds it
 * (caller must no-op cleanly — we do NOT throw so the loser path is silent).
 */
export async function acquireClassifierLock(args: {
  repoId: string;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // 1. Self-heal: sweep stale locks left by a crashed run.
    await tx.classifierLock.deleteMany({
      where: {
        startedAt: { lt: new Date(Date.now() - CLASSIFIER_LOCK_STALE_MS) },
      },
    });

    // 2. Preflight: is a live run already holding this repo's lock?
    const existing = await tx.classifierLock.findUnique({
      where: { repoId: args.repoId },
    });
    if (existing) return false;

    // 3. Claim it.
    await tx.classifierLock.create({ data: { repoId: args.repoId } });
    return true;
  });
}

/**
 * Release the lock for a repo. Idempotent (deleteMany, not delete) so it is safe
 * to call from a `finally` even if the lock was never held / already swept.
 */
export async function releaseClassifierLock(args: {
  repoId: string;
}): Promise<void> {
  await prisma.classifierLock.deleteMany({ where: { repoId: args.repoId } });
}
