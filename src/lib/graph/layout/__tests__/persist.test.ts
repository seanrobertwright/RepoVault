// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { computeAndPersistLayout } from "@/lib/graph/layout/persist";
import { LAYOUT_VERSION } from "@/lib/graph/layout/version";

/**
 * Real-DB proof of the lock-and-append guarantee (LAYOUT-08, D-01/D-03/D-04).
 *
 * Uses the shared dev.db with a throwaway User+Repo (seedRepo), scoping every
 * row to that repoId so teardown (cleanupUser) cascade-deletes cleanly. Runs
 * under fileParallelism:false like reachability.test.ts (Pitfall: vitest+libsql
 * write-deadlock — one real-DB writer at a time).
 *
 * The core assertion: after a resync that appends a new tip, every existing
 * reachable commit's persisted x/y/laneIdx is byte-identical (history never
 * visually reshuffles — the whole point of D-01).
 */

let userId: string;
let repoId: string;

// Distinct, increasing committer dates → deterministic newest→oldest ordering.
const AT = (min: number) =>
  `2026-01-01T00:0${min}:00.000Z`;

async function seedCommit(sha: string, committedAt: string): Promise<void> {
  // Raw INSERT OR IGNORE — libsql adapter rejects createMany({skipDuplicates}).
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "Commit" ` +
      `("sha","repoId","authorName","authorEmail","authoredAt","committerName","committerEmail","committedAt","message","unreachable","firstSeenAt") ` +
      `VALUES ('${sha}','${repoId}','t','t@x','${committedAt}','t','t@x','${committedAt}','msg ${sha}',0,CURRENT_TIMESTAMP)`
  );
}

async function seedParent(childSha: string, parentSha: string, idx: number): Promise<void> {
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "CommitParent" ("repoId","childSha","parentSha","parentIndex") ` +
      `VALUES ('${repoId}','${childSha}','${parentSha}',${idx})`
  );
}

type LayoutSnapshot = Record<string, { x: number; y: number; laneIdx: number; layoutVersion: number }>;

async function readLayout(): Promise<LayoutSnapshot> {
  const rows = await prisma.commitLayout.findMany({
    where: { repoId },
    select: { commitSha: true, x: true, y: true, laneIdx: true, layoutVersion: true },
  });
  return Object.fromEntries(
    rows.map((r) => [r.commitSha, { x: r.x, y: r.y, laneIdx: r.laneIdx, layoutVersion: r.layoutVersion }])
  );
}

beforeAll(async () => {
  const seed = await seedRepo("layout");
  userId = seed.userId;
  repoId = seed.repoId;

  // Initial history: a linear trunk c1←c2←c3←c4 plus a branch commit b1 off c2.
  await seedCommit("c1", AT(0));
  await seedCommit("c2", AT(1));
  await seedCommit("c3", AT(2));
  await seedCommit("b1", AT(3));
  await seedCommit("c4", AT(4));

  await seedParent("c2", "c1", 0);
  await seedParent("c3", "c2", 0);
  await seedParent("b1", "c2", 0);
  await seedParent("c4", "c3", 0);

  // One default branch pointing at the trunk tip.
  await prisma.branch.create({
    data: { repoId, name: "main", headSha: "c4", isDefault: true },
  });
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

describe("computeAndPersistLayout (LAYOUT-08, lock-and-append)", () => {
  it("persists deterministic grid positions stamping LAYOUT_VERSION, scoped by repoId", async () => {
    const summary = await computeAndPersistLayout(repoId);
    expect(summary.written).toBe(5); // c1,c2,c3,b1,c4

    const snap = await readLayout();
    expect(Object.keys(snap).sort()).toEqual(["b1", "c1", "c2", "c3", "c4"]);

    // Every row stamps the current version explicitly (never the schema default).
    for (const sha of Object.keys(snap)) {
      expect(snap[sha].layoutVersion).toBe(LAYOUT_VERSION);
    }
    // x mirrors laneIdx (D-02 raw grid ints).
    for (const sha of Object.keys(snap)) {
      expect(snap[sha].x).toBe(snap[sha].laneIdx);
    }
  });

  it("preserves every existing reachable position byte-for-byte when a new tip is appended (D-01)", async () => {
    const before = await readLayout();
    const beforeMaxRow = Math.max(...Object.values(before).map((p) => p.y));

    // Resync: a new tip c5 lands on the trunk, and main advances to it.
    await seedCommit("c5", AT(5));
    await seedParent("c5", "c4", 0);
    await prisma.branch.update({
      where: { repoId_name: { repoId, name: "main" } },
      data: { headSha: "c5" },
    });

    await computeAndPersistLayout(repoId);
    const after = await readLayout();

    // Lock: every pre-existing commit keeps identical x, y, laneIdx.
    for (const sha of Object.keys(before)) {
      expect(after[sha].x).toBe(before[sha].x);
      expect(after[sha].y).toBe(before[sha].y);
      expect(after[sha].laneIdx).toBe(before[sha].laneIdx);
    }

    // Append: the new tip has its own row, above the previous maximum.
    expect(after["c5"]).toBeDefined();
    expect(after["c5"].y).toBeGreaterThan(beforeMaxRow);
    expect(after["c5"].layoutVersion).toBe(LAYOUT_VERSION);
  });

  it("recomputes a stale-version row on the next run while frozen rows stay put (D-03)", async () => {
    const before = await readLayout();

    // Artificially stale one row (simulates a pre-bump persisted row).
    await prisma.$executeRawUnsafe(
      `UPDATE "CommitLayout" SET "layoutVersion" = 0 WHERE "repoId" = '${repoId}' AND "commitSha" = 'c1'`
    );

    await computeAndPersistLayout(repoId);
    const after = await readLayout();

    // The staled row is recomputed and re-stamped to the current version.
    expect(after["c1"].layoutVersion).toBe(LAYOUT_VERSION);

    // All other (frozen, fresh-reachable) rows keep their x/y/laneIdx.
    for (const sha of Object.keys(before)) {
      if (sha === "c1") continue;
      expect(after[sha].x).toBe(before[sha].x);
      expect(after[sha].y).toBe(before[sha].y);
      expect(after[sha].laneIdx).toBe(before[sha].laneIdx);
    }
  });

  it("never writes CommitLayout rows outside the scoped repoId (ASVS V4)", async () => {
    const rows = await prisma.commitLayout.findMany({
      where: {},
      select: { repoId: true, commitSha: true },
    });
    const seededShas = new Set(["c1", "c2", "c3", "b1", "c4", "c5"]);
    // Every row this test authored carries the seeded repoId; no cross-repo leak.
    for (const r of rows) {
      if (seededShas.has(r.commitSha) && r.repoId !== repoId) {
        throw new Error(`row ${r.commitSha} leaked to repo ${r.repoId}`);
      }
    }
    const mine = rows.filter((r) => r.repoId === repoId);
    expect(mine.every((r) => r.repoId === repoId)).toBe(true);
    expect(mine.length).toBe(6); // c1..c4, b1, c5
  });
});
