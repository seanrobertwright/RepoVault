// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { GitHubCommit } from "@/lib/graph/types";

/**
 * persist.ts unit tests — mock the Prisma client so we can assert the EXACT
 * shape of calls: 500-row batches via raw `INSERT OR IGNORE` (libsql adapter
 * does not accept `skipDuplicates`), deleteMany + createMany with NO
 * skipDuplicates for Branch/GitTag. The live-DB round-trip for the octopus
 * fixture is covered in reachability.test.ts.
 */

// Transaction invocations — interactive form for commits, array form for
// branches/tags. We capture both shapes.
const executeRawCalls: string[] = [];

const txMock = vi
  .fn()
  .mockImplementation(async (arg: unknown) => {
    if (typeof arg === "function") {
      await (arg as (tx: unknown) => Promise<void>)({
        $executeRawUnsafe: (sql: string) => {
          executeRawCalls.push(sql);
          return Promise.resolve(0);
        },
      });
      return;
    }
    // Array form — just resolve.
    return;
  });

const syncJobUpdate = vi.fn().mockResolvedValue(undefined);
const branchDeleteMany = vi.fn().mockReturnValue({ __op: "branch.deleteMany" });
const branchCreateMany = vi.fn().mockReturnValue({ __op: "branch.createMany" });
const gitTagDeleteMany = vi.fn().mockReturnValue({ __op: "gitTag.deleteMany" });
const gitTagCreateMany = vi.fn().mockReturnValue({ __op: "gitTag.createMany" });

// Boundary-parent lookup (pass 2). Default: nothing pre-exists in the DB, so a
// parentSha outside the fetched set is treated as a true boundary parent.
const queryRawCalls: string[] = [];
const queryRawUnsafe = vi
  .fn()
  .mockImplementation((sql: string) => {
    queryRawCalls.push(sql);
    return Promise.resolve([] as { sha: string }[]);
  });

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (arg: unknown) => txMock(arg),
    $queryRawUnsafe: (sql: string) => queryRawUnsafe(sql),
    syncJob: { update: (d: unknown) => syncJobUpdate(d) },
    branch: {
      deleteMany: (d: unknown) => branchDeleteMany(d),
      createMany: (d: unknown) => branchCreateMany(d),
    },
    gitTag: {
      deleteMany: (d: unknown) => gitTagDeleteMany(d),
      createMany: (d: unknown) => gitTagCreateMany(d),
    },
  },
}));

// Import AFTER vi.mock.
const { persistCommits, persistBranches, persistGitTags } = await import(
  "@/lib/graph/sync/persist"
);

const FX = join(process.cwd(), "src", "__tests__", "fixtures");

beforeEach(() => {
  txMock.mockClear();
  executeRawCalls.length = 0;
  queryRawCalls.length = 0;
  queryRawUnsafe.mockClear();
  syncJobUpdate.mockClear();
  branchDeleteMany.mockClear();
  branchCreateMany.mockClear();
  gitTagDeleteMany.mockClear();
  gitTagCreateMany.mockClear();
});

function fakeCommit(sha: string, parents: string[] = []): GitHubCommit {
  return {
    sha,
    commit: {
      author: { name: "A", email: "a@x", date: "2026-01-01T00:00:00Z" },
      committer: { name: "A", email: "a@x", date: "2026-01-01T00:00:00Z" },
      message: `msg ${sha}`,
    },
    author: null,
    committer: null,
    parents: parents.map((p) => ({ sha: p })),
  };
}

describe("persistCommits (SYNC-02)", () => {
  it("inserts all 1100 commits FIRST (500/500/100), then parent edges (500/500/99), with per-batch progress", async () => {
    const commits: GitHubCommit[] = [];
    for (let i = 0; i < 1100; i++) commits.push(fakeCommit(`c${i}`, i > 0 ? [`c${i - 1}`] : []));

    const persisted = await persistCommits({
      repoId: "repoA",
      commits,
      jobId: "jobA",
    });

    expect(persisted).toBe(1100);
    // Pass 1: 3 commit transactions. Pass 2: 3 parent transactions (1099 edges).
    expect(txMock).toHaveBeenCalledTimes(6);
    // Progress tracks COMMITS only — 3 updates, one per commit batch.
    expect(syncJobUpdate).toHaveBeenCalledTimes(3);

    expect(executeRawCalls.length).toBe(6);
    const commitInserts = executeRawCalls.filter((s) => s.includes('INTO "Commit"'));
    const parentInserts = executeRawCalls.filter((s) => s.includes('INTO "CommitParent"'));
    expect(commitInserts.length).toBe(3);
    expect(parentInserts.length).toBe(3);

    // Commits are emitted BEFORE any parent edge so every in-window parent has a
    // row to reference regardless of batch order (fork-boundary fix).
    const firstParentIdx = executeRawCalls.findIndex((s) => s.includes('INTO "CommitParent"'));
    const lastCommitIdx =
      executeRawCalls.length - 1 - [...executeRawCalls].reverse().findIndex((s) => s.includes('INTO "Commit"'));
    expect(lastCommitIdx).toBeLessThan(firstParentIdx);

    // Every generated INSERT uses OR IGNORE to match skipDuplicates:true semantics
    // against the libsql adapter (which does not accept the createMany option).
    for (const sql of commitInserts) expect(sql).toMatch(/^INSERT OR IGNORE INTO "Commit"/);
    for (const sql of parentInserts) expect(sql).toMatch(/^INSERT OR IGNORE INTO "CommitParent"/);

    // Count VALUES tuples via the comma between ) and ( — commit batches 500/500/100.
    const commitSizes = commitInserts.map((sql) => (sql.match(/\),\(/g)?.length ?? 0) + 1);
    expect(commitSizes).toEqual([500, 500, 100]);
    // 1099 parent edges (c0 has none) → 500/500/99.
    const parentSizes = parentInserts.map((sql) => (sql.match(/\),\(/g)?.length ?? 0) + 1);
    expect(parentSizes).toEqual([500, 500, 99]);

    // All parents are in the fetched set → no boundary lookup fires.
    expect(queryRawCalls.length).toBe(0);

    // Progress increments 500/500/100 in order.
    const increments = syncJobUpdate.mock.calls.map(
      (c) => (c[0] as { data: { progress: { increment: number } } }).data.progress.increment
    );
    expect(increments).toEqual([500, 500, 100]);
  });

  it("DROPS a boundary parent (parentSha outside the fetched set with no Commit row) so the FK holds", async () => {
    // c1 -> c0 (in window); c0 -> boundaryRoot (NOT fetched, not in DB).
    const commits = [fakeCommit("c1", ["c0"]), fakeCommit("c0", ["boundaryRoot"])];

    await persistCommits({ repoId: "repoBoundary", commits, jobId: "jobB" });

    // The boundary lookup ran for the one out-of-window parent and found nothing.
    expect(queryRawCalls.length).toBe(1);
    expect(queryRawCalls[0]).toContain("'boundaryRoot'");

    const parentInserts = executeRawCalls.filter((s) => s.includes('INTO "CommitParent"'));
    expect(parentInserts.length).toBe(1);
    // Only the in-window edge c1->c0 survives; c0->boundaryRoot is dropped.
    expect(parentInserts[0]).toContain("'c1','c0'");
    expect(parentInserts[0]).not.toContain("boundaryRoot");
    expect((parentInserts[0].match(/\),\(/g)?.length ?? 0) + 1).toBe(1);
  });

  it("KEEPS an out-of-window parent that already has a Commit row (incremental sync)", async () => {
    // Incremental fetch of only c2; its parent c1 was synced earlier (in DB).
    queryRawUnsafe.mockResolvedValueOnce([{ sha: "c1" }]);
    const commits = [fakeCommit("c2", ["c1"])];

    await persistCommits({ repoId: "repoIncr", commits, jobId: "jobI" });

    const parentInserts = executeRawCalls.filter((s) => s.includes('INTO "CommitParent"'));
    expect(parentInserts.length).toBe(1);
    expect(parentInserts[0]).toContain("'c2','c1'");
  });

  it("octopus-merge commit emits parentIndex 0,1,2 rows in source order", async () => {
    const fixture = JSON.parse(
      readFileSync(join(FX, "sync", "octopus-merge.json"), "utf8")
    ) as { commits: GitHubCommit[]; repoId: string };

    await persistCommits({
      repoId: fixture.repoId,
      commits: fixture.commits,
      jobId: "jobOcto",
    });

    const parentInserts = executeRawCalls.filter((s) => s.includes('INTO "CommitParent"'));
    expect(parentInserts.length).toBe(1);
    const sql = parentInserts[0];
    // Each tuple is (repoId, childSha, parentSha, parentIndex) after FOUND-07.
    // Order = p1111(0), p2222(1), p3333(2), all scoped to the fixture repoId.
    expect(sql).toMatch(
      /\('test-repo-octopus','merge0','p1111',0\),\('test-repo-octopus','merge0','p2222',1\),\('test-repo-octopus','merge0','p3333',2\)/
    );

    // The three root commits contribute 0 parent rows each — so the only tuples
    // in the CommitParent insert are the three merge tuples above.
    expect((sql.match(/\),\(/g)?.length ?? 0) + 1).toBe(3);
  });
});

describe("persistBranches (SYNC-03, Pitfall 5)", () => {
  it("deletes all branches for the repo, then inserts new ones — NO skipDuplicates", async () => {
    await persistBranches({
      repoId: "repoB",
      branches: [
        { name: "main", commit: { sha: "sha1" }, protected: true },
        { name: "dev", commit: { sha: "sha2" }, protected: false },
      ],
    });

    expect(txMock).toHaveBeenCalledTimes(1);
    expect(branchDeleteMany).toHaveBeenCalledWith({ where: { repoId: "repoB" } });
    expect(branchCreateMany).toHaveBeenCalledTimes(1);

    const createArg = branchCreateMany.mock.calls[0]![0] as {
      data: Array<Record<string, unknown>>;
      skipDuplicates?: boolean;
    };
    expect(createArg.skipDuplicates).toBeUndefined();
    expect(createArg.data.length).toBe(2);
    expect(createArg.data[0]).toMatchObject({
      repoId: "repoB",
      name: "main",
      headSha: "sha1",
      isProtected: true,
      isDefault: false,
    });
  });
});

describe("persistGitTags (SYNC-03, Pitfall 5)", () => {
  it("deletes all tags for the repo, then inserts new ones — NO skipDuplicates", async () => {
    await persistGitTags({
      repoId: "repoT",
      tags: [{ name: "v1.0.0", commit: { sha: "tagSha" } }],
    });

    expect(txMock).toHaveBeenCalledTimes(1);
    expect(gitTagDeleteMany).toHaveBeenCalledWith({ where: { repoId: "repoT" } });
    expect(gitTagCreateMany).toHaveBeenCalledTimes(1);
    const createArg = gitTagCreateMany.mock.calls[0]![0] as {
      data: Array<Record<string, unknown>>;
      skipDuplicates?: boolean;
    };
    expect(createArg.skipDuplicates).toBeUndefined();
    expect(createArg.data[0]).toMatchObject({
      repoId: "repoT",
      name: "v1.0.0",
      targetSha: "tagSha",
    });
  });
});
