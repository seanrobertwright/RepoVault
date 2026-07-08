// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { reconcileReachability, bfsAncestors } from "@/lib/graph/sync/reachability";

/**
 * Force-push reconciliation (SYNC-06). Uses the live dev.db with a
 * throwaway User+Repo; all commit rows are scoped to that repo so the
 * test can freely delete them on teardown.
 */

const FX = join(process.cwd(), "src", "__tests__", "fixtures", "sync");
const forcePush = JSON.parse(readFileSync(join(FX, "force-push.json"), "utf8")) as {
  oldHistory: Array<{ sha: string; parents: Array<{ sha: string }> }>;
  oldTipSha: string;
  newHistory: Array<{ sha: string; parents: Array<{ sha: string }> }>;
  newTipSha: string;
  expectedUnreachable: string[];
  expectedReachable: string[];
};

let userId: string;
let repoId: string;

async function seedHistory(
  entries: Array<{ sha: string; parents: Array<{ sha: string }> }>
): Promise<void> {
  // Raw INSERT OR IGNORE — libsql adapter rejects createMany({skipDuplicates}).
  // Histories overlap (aaa1, aaa2 shared between old and new), so we need
  // no-op semantics on duplicate SHAs. Same reasoning as persist.ts.
  for (const e of entries) {
    await prisma.$executeRawUnsafe(
      `INSERT OR IGNORE INTO "Commit" ` +
        `("sha","repoId","authorName","authorEmail","authoredAt","committerName","committerEmail","committedAt","message","unreachable","firstSeenAt") ` +
        `VALUES ('${e.sha}','${repoId}','t','t@x','2026-01-01T00:00:00.000Z','t','t@x','2026-01-01T00:00:00.000Z','msg ${e.sha}',0,CURRENT_TIMESTAMP)`
    );
  }
  for (const e of entries) {
    for (let idx = 0; idx < e.parents.length; idx++) {
      const p = e.parents[idx];
      await prisma.$executeRawUnsafe(
        `INSERT OR IGNORE INTO "CommitParent" ("repoId","childSha","parentSha","parentIndex") ` +
          `VALUES ('${repoId}','${e.sha}','${p.sha}',${idx})`
      );
    }
  }
}

beforeAll(async () => {
  const seed = await seedRepo("reach");
  userId = seed.userId;
  repoId = seed.repoId;

  // Seed the union of old and new histories.
  await seedHistory(forcePush.oldHistory);
  await seedHistory(forcePush.newHistory);
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

describe("reconcileReachability (SYNC-06)", () => {
  it("walks parents from oldTip and newTip and flips unreachable=true for commits only in oldHistory", async () => {
    // Sanity: bfsAncestors(newTip) contains aaa1, aaa2, bbb3, bbb4.
    const newAncestors = await bfsAncestors(repoId, forcePush.newTipSha);
    expect([...newAncestors].sort()).toEqual(["aaa1", "aaa2", "bbb3", "bbb4"].sort());

    const result = await reconcileReachability(
      repoId,
      forcePush.oldTipSha,
      forcePush.newTipSha
    );

    expect(result.markedUnreachable.sort()).toEqual(forcePush.expectedUnreachable.sort());

    const rows = await prisma.commit.findMany({
      where: { repoId },
      select: { sha: true, unreachable: true },
      orderBy: { sha: "asc" },
    });
    const byShaUnreachable = Object.fromEntries(rows.map((r) => [r.sha, r.unreachable]));
    expect(byShaUnreachable["aaa3"]).toBe(true);
    expect(byShaUnreachable["aaa4"]).toBe(true);
    expect(byShaUnreachable["aaa1"]).toBe(false);
    expect(byShaUnreachable["aaa2"]).toBe(false);
    expect(byShaUnreachable["bbb3"]).toBe(false);
    expect(byShaUnreachable["bbb4"]).toBe(false);
  });

  it("flips unreachable=false when a previously-unreachable commit becomes reachable again (git reset back)", async () => {
    // After the first test, aaa3 + aaa4 are unreachable. Simulate `git reset --hard aaa4` —
    // tip moves back to aaa4 which transitively reaches aaa3 again.
    const result = await reconcileReachability(repoId, forcePush.newTipSha, forcePush.oldTipSha);

    expect(result.markedReachableAgain.sort()).toEqual(["aaa3", "aaa4"]);
    // bbb3 + bbb4 are NOT reachable from aaa4 — they should now be unreachable.
    expect(result.markedUnreachable.sort()).toEqual(["bbb3", "bbb4"]);

    const rows = await prisma.commit.findMany({
      where: { repoId },
      select: { sha: true, unreachable: true },
    });
    const map = Object.fromEntries(rows.map((r) => [r.sha, r.unreachable]));
    expect(map["aaa3"]).toBe(false);
    expect(map["aaa4"]).toBe(false);
    expect(map["bbb3"]).toBe(true);
    expect(map["bbb4"]).toBe(true);
  });

  it("is a no-op on first sync (oldTipSha === null)", async () => {
    const result = await reconcileReachability(repoId, null, forcePush.newTipSha);
    expect(result.markedUnreachable).toEqual([]);
    expect(result.markedReachableAgain).toEqual([]);
  });

  it("is a no-op when oldTip === newTip", async () => {
    const result = await reconcileReachability(repoId, forcePush.newTipSha, forcePush.newTipSha);
    expect(result.markedUnreachable).toEqual([]);
    expect(result.markedReachableAgain).toEqual([]);
  });
});
