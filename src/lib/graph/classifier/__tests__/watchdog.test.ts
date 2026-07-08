// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { resetStuckClassifications } from "@/lib/graph/classifier/watchdog";

/**
 * Watchdog tests — resetStuckClassifications() deletes rows where
 * status='classifying' AND classifiedAt older than the WATCHDOG_STALE_MS
 * cutoff (65 min, COST-02). The cutoff must exceed the worst-case ~1hr
 * rate-limit queue pause so a paused-but-live batch is never discarded.
 */

let userId: string;
let repoId: string;

async function seedCommit(sha: string): Promise<void> {
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "Commit" ` +
      `("sha","repoId","authorName","authorEmail","authoredAt","committerName","committerEmail","committedAt","message","unreachable","firstSeenAt") ` +
      `VALUES ('${sha}','${repoId}','t','t@x','2026-01-01T00:00:00.000Z','t','t@x','2026-01-01T00:00:00.000Z','msg',0,CURRENT_TIMESTAMP)`
  );
}

beforeAll(async () => {
  const seed = await seedRepo("wd");
  userId = seed.userId;
  repoId = seed.repoId;
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

beforeEach(async () => {
  await prisma.commitClassification.deleteMany({
    where: { commit: { repoId } },
  });
});

describe("resetStuckClassifications", () => {
  it("deletes only classifying rows older than the 65-min cutoff; retains newer + non-classifying", async () => {
    await seedCommit("old00070"); // 70 min classifying — DELETED
    await seedCommit("stuck010"); // 10 min classifying — RETAINED (below cutoff)
    await seedCommit("fresh001"); // 1 min classifying — RETAINED
    await seedCommit("done0070"); // 70 min classified — RETAINED (not classifying)

    const seventyMinAgo = new Date(Date.now() - 70 * 60 * 1000);
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const oneMinAgo = new Date(Date.now() - 1 * 60 * 1000);

    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "old00070",
        types: "[]",
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classifying",
        classifiedAt: seventyMinAgo,
      },
    });
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "stuck010",
        types: "[]",
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classifying",
        classifiedAt: tenMinAgo,
      },
    });
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "fresh001",
        types: "[]",
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classifying",
        classifiedAt: oneMinAgo,
      },
    });
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "done0070",
        types: '["feat"]',
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classified",
        classifiedAt: seventyMinAgo,
      },
    });

    const count = await resetStuckClassifications(repoId);
    expect(count).toBe(1);

    expect(
      await prisma.commitClassification.findUnique({
        where: { repoId_commitSha: { repoId, commitSha: "old00070" } },
      })
    ).toBeNull();
    expect(
      await prisma.commitClassification.findUnique({
        where: { repoId_commitSha: { repoId, commitSha: "stuck010" } },
      })
    ).not.toBeNull();
    expect(
      await prisma.commitClassification.findUnique({
        where: { repoId_commitSha: { repoId, commitSha: "fresh001" } },
      })
    ).not.toBeNull();
    expect(
      await prisma.commitClassification.findUnique({
        where: { repoId_commitSha: { repoId, commitSha: "done0070" } },
      })
    ).not.toBeNull();
  });

  it("does NOT delete a 30-min-old batch paused by rate-limiting (429-mid-batch fixture)", async () => {
    // A batch p-queue-paused by a 429 can sit in status='classifying' for up
    // to the ~1hr primary rate-limit window. At 30 min it is paused-but-live
    // and its paid/in-flight rows must survive the watchdog (COST-02).
    await seedCommit("paused30");
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "paused30",
        types: "[]",
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classifying",
        classifiedAt: thirtyMinAgo,
      },
    });

    const count = await resetStuckClassifications(repoId);
    expect(count).toBe(0);
    expect(
      await prisma.commitClassification.findUnique({
        where: { repoId_commitSha: { repoId, commitSha: "paused30" } },
      })
    ).not.toBeNull();
  });

  it("returns 0 when no stuck rows exist", async () => {
    const count = await resetStuckClassifications(repoId);
    expect(count).toBe(0);
  });
});
