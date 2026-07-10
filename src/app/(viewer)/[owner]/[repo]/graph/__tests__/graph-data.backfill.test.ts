// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { loadGraphData } from "../graph-data";

/**
 * Real-DB proof for the Plan 24-09 lazy on-load backfill (GAP 1, BLOCKER).
 *
 * The bug: the Phase 23 layout engine (`computeAndPersistLayout`) was never
 * invoked in production, so a synced repo has Commit rows but ZERO CommitLayout
 * rows and the graph renders "0 commits". This test reproduces that exact state
 * — commits seeded, NO CommitLayout — passes it through the real `loadGraphData`
 * seam, and proves the graph now renders (non-empty positions) because the
 * on-load backfill populated CommitLayout behind the ownership gate.
 *
 * Uses the shared dev.db with a throwaway User+Repo (seedRepo), scoping every
 * row to that repoId so teardown (cleanupUser) cascade-deletes cleanly. Runs
 * under the repo-wide fileParallelism:false (libsql single-writer, fact 16-02),
 * mirroring src/lib/graph/layout/__tests__/persist.test.ts.
 */

let userId: string;
let repoId: string;
let owner: string;
let name: string;

const AT = (min: number) => `2026-02-01T00:0${min}:00.000Z`;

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

beforeAll(async () => {
  const seed = await seedRepo("graphbackfill");
  userId = seed.userId;
  repoId = seed.repoId;

  // Linear trunk c1←c2←c3 and a default branch at the tip. NO CommitLayout rows
  // are seeded — this is the "synced but unlaid-out" state the backfill heals.
  await seedCommit("c1", AT(0));
  await seedCommit("c2", AT(1));
  await seedCommit("c3", AT(2));
  await seedParent("c2", "c1", 0);
  await seedParent("c3", "c2", 0);
  await prisma.branch.create({
    data: { repoId, name: "main", headSha: "c3", isDefault: true },
  });

  const repo = await prisma.repo.findUnique({
    where: { id: repoId },
    select: { owner: true, name: true },
  });
  owner = repo!.owner;
  name = repo!.name;
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

describe("loadGraphData lazy backfill (Plan 24-09, real DB)", () => {
  it("renders a non-empty graph for a synced repo with ZERO CommitLayout rows (backfill populates it)", async () => {
    // Precondition: the gap state — commits exist, no layout.
    expect(await prisma.commit.count({ where: { repoId } })).toBe(3);
    expect(await prisma.commitLayout.count({ where: { repoId } })).toBe(0);

    const result = await loadGraphData(owner, name, userId);

    // The whole point: a synced-but-unlaid-out repo now renders (not "0 commits").
    expect(result).not.toBeNull();
    expect(result!.positions.length).toBe(3);
    // The backfill persisted the layout for every commit.
    expect(await prisma.commitLayout.count({ where: { repoId } })).toBe(3);
  });

  it("is idempotent — a second load returns the same non-empty graph without duplicating rows", async () => {
    const result = await loadGraphData(owner, name, userId);

    expect(result!.positions.length).toBe(3);
    // Already-current → no recompute churn, no duplicate rows.
    expect(await prisma.commitLayout.count({ where: { repoId } })).toBe(3);
  });
});
