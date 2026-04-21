// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { resetStuckClassifications } from "@/lib/graph/classifier/watchdog";

/**
 * Watchdog tests — resetStuckClassifications() deletes rows where
 * status='classifying' AND classifiedAt older than 5 minutes.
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
  it("deletes stuck classifying rows older than 5 minutes, leaves others alone", async () => {
    await seedCommit("stuck001");
    await seedCommit("fresh001");
    await seedCommit("done0001");

    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const oneMinAgo = new Date(Date.now() - 1 * 60 * 1000);
    const twentyMinAgo = new Date(Date.now() - 20 * 60 * 1000);

    await prisma.commitClassification.create({
      data: {
        commitSha: "stuck001",
        types: "[]",
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classifying",
        classifiedAt: tenMinAgo,
      },
    });
    await prisma.commitClassification.create({
      data: {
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
        commitSha: "done0001",
        types: '["feat"]',
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classified",
        classifiedAt: twentyMinAgo,
      },
    });

    const count = await resetStuckClassifications();
    expect(count).toBe(1);

    expect(
      await prisma.commitClassification.findUnique({
        where: { commitSha: "stuck001" },
      })
    ).toBeNull();
    expect(
      await prisma.commitClassification.findUnique({
        where: { commitSha: "fresh001" },
      })
    ).not.toBeNull();
    expect(
      await prisma.commitClassification.findUnique({
        where: { commitSha: "done0001" },
      })
    ).not.toBeNull();
  });

  it("returns 0 when no stuck rows exist", async () => {
    const count = await resetStuckClassifications();
    expect(count).toBe(0);
  });
});
