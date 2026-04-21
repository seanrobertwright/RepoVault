/**
 * Single-flight sync lock (SYNC-12).
 *
 * Enforces "at most one active SyncJob per repo" via an application-level
 * preflight inside an interactive `$transaction(async tx => ...)`. Prisma
 * SQLite has no partial unique indexes (Pitfall 2), so we cannot use a
 * unique constraint like `WHERE status IN ('queued','running')` — instead
 * we do a `findFirst` for any active job and then `create` atomically.
 *
 * This is single-process local-only per PROJECT.md — the RepoVault app runs
 * inside one Next.js server process and one worker thread, both sharing the
 * same Prisma client and the same libsql connection, so the transaction's
 * serialized view of SyncJob rows is sufficient to prevent double-queueing.
 *
 * Uses the interactive form of $transaction because the preflight read must
 * happen inside the same tx that creates the row (Pitfall 9 — array form
 * cannot mix reads with subsequent writes that depend on them).
 */
import { prisma } from "@/lib/prisma";
import { SyncAlreadyInFlightError, type SyncJobKind } from "@/lib/graph/types";

export interface SyncLock {
  jobId: string;
  release: (
    status: "completed" | "failed",
    lastError?: string | null
  ) => Promise<void>;
}

export async function acquireSyncLock(args: {
  repoId: string;
  kind: SyncJobKind;
}): Promise<SyncLock> {
  return prisma.$transaction(async (tx) => {
    const active = await tx.syncJob.findFirst({
      where: {
        repoId: args.repoId,
        status: { in: ["queued", "running"] },
      },
      orderBy: { startedAt: "desc" },
    });
    if (active) throw new SyncAlreadyInFlightError(active.id);

    const job = await tx.syncJob.create({
      data: {
        repoId: args.repoId,
        kind: args.kind,
        status: "queued",
        progress: 0,
      },
    });

    return {
      jobId: job.id,
      release: (status, lastError = null) =>
        releaseSyncLock({ jobId: job.id, status, lastError }),
    };
  });
}

export async function releaseSyncLock(args: {
  jobId: string;
  status: "completed" | "failed";
  lastError?: string | null;
}): Promise<void> {
  await prisma.syncJob.update({
    where: { id: args.jobId },
    data: {
      status: args.status,
      lastError: args.lastError ?? null,
      completedAt: new Date(),
    },
  });
}
