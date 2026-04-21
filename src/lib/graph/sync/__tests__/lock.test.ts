// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { SyncAlreadyInFlightError } from "@/lib/graph/types";
import { acquireSyncLock, releaseSyncLock } from "@/lib/graph/sync/lock";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";

/**
 * Single-flight sync lock (SYNC-12). Uses a live throwaway Repo so we can
 * exercise the real Prisma $transaction semantics — the core correctness
 * guarantee (no two active SyncJobs per repo) only holds when the preflight
 * read and the create happen in the same interactive transaction.
 */

let userId: string;
let repoId: string;

beforeAll(async () => {
  const seed = await seedRepo("lock");
  userId = seed.userId;
  repoId = seed.repoId;
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

describe("acquireSyncLock (SYNC-12)", () => {
  it("creates a SyncJob row with status=queued and returns {jobId, release}", async () => {
    const lock = await acquireSyncLock({ repoId, kind: "full" });
    expect(lock.jobId).toBeTruthy();
    const row = await prisma.syncJob.findUnique({ where: { id: lock.jobId } });
    expect(row?.status).toBe("queued");
    expect(row?.kind).toBe("full");
    expect(row?.repoId).toBe(repoId);
    // Cleanup via release so the next test starts clean.
    await lock.release("completed");
    const after = await prisma.syncJob.findUnique({ where: { id: lock.jobId } });
    expect(after?.status).toBe("completed");
    expect(after?.completedAt).not.toBeNull();
  });

  it("throws SyncAlreadyInFlightError when a queued/running job already exists for the repo", async () => {
    const first = await acquireSyncLock({ repoId, kind: "full" });
    let caught: unknown = null;
    try {
      await acquireSyncLock({ repoId, kind: "incremental" });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SyncAlreadyInFlightError);
    expect((caught as SyncAlreadyInFlightError).existingJobId).toBe(first.jobId);

    // Still only ONE active job after the failed attempt.
    const active = await prisma.syncJob.findMany({
      where: { repoId, status: { in: ["queued", "running"] } },
    });
    expect(active.length).toBe(1);
    expect(active[0].id).toBe(first.jobId);

    await first.release("completed");
  });

  it("allows a fresh lock after the prior job transitions to completed", async () => {
    // Previous tests already released. Acquire + release + reacquire cleanly.
    const first = await acquireSyncLock({ repoId, kind: "full" });
    await first.release("completed");
    const second = await acquireSyncLock({ repoId, kind: "incremental" });
    expect(second.jobId).not.toBe(first.jobId);
    await second.release("failed", "simulated error");

    const row = await prisma.syncJob.findUnique({ where: { id: second.jobId } });
    expect(row?.status).toBe("failed");
    expect(row?.lastError).toBe("simulated error");
  });

  it("releaseSyncLock stamps status + completedAt + lastError", async () => {
    const lock = await acquireSyncLock({ repoId, kind: "full" });
    await releaseSyncLock({ jobId: lock.jobId, status: "failed", lastError: "boom" });
    const row = await prisma.syncJob.findUnique({ where: { id: lock.jobId } });
    expect(row?.status).toBe("failed");
    expect(row?.lastError).toBe("boom");
    expect(row?.completedAt).not.toBeNull();
  });
});
