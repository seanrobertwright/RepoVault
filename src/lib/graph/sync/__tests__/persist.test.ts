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

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (arg: unknown) => txMock(arg),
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
  it("batches 1100 commits into 3 transactions of 500/500/100 with per-batch progress updates", async () => {
    const commits: GitHubCommit[] = [];
    for (let i = 0; i < 1100; i++) commits.push(fakeCommit(`c${i}`, i > 0 ? [`c${i - 1}`] : []));

    const persisted = await persistCommits({
      repoId: "repoA",
      commits,
      jobId: "jobA",
    });

    expect(persisted).toBe(1100);
    expect(txMock).toHaveBeenCalledTimes(3);
    expect(syncJobUpdate).toHaveBeenCalledTimes(3);

    // Each transaction emits one Commit INSERT and one CommitParent INSERT
    // (first batch has 499 parent rows because c0 has no parents; still one SQL stmt).
    expect(executeRawCalls.length).toBe(6);
    const commitInserts = executeRawCalls.filter((s) => s.includes('INTO "Commit"'));
    const parentInserts = executeRawCalls.filter((s) => s.includes('INTO "CommitParent"'));
    expect(commitInserts.length).toBe(3);
    expect(parentInserts.length).toBe(3);

    // Every generated INSERT uses OR IGNORE to match skipDuplicates:true semantics
    // against the libsql adapter (which does not accept the createMany option).
    for (const sql of commitInserts) expect(sql).toMatch(/^INSERT OR IGNORE INTO "Commit"/);
    for (const sql of parentInserts) expect(sql).toMatch(/^INSERT OR IGNORE INTO "CommitParent"/);

    // Count VALUES tuples via the comma between ) and ( — batch sizes 500, 500, 100.
    const batchSizes = commitInserts.map((sql) => (sql.match(/\),\(/g)?.length ?? 0) + 1);
    expect(batchSizes).toEqual([500, 500, 100]);

    // Progress increments 500/500/100 in order.
    const increments = syncJobUpdate.mock.calls.map(
      (c) => (c[0] as { data: { progress: { increment: number } } }).data.progress.increment
    );
    expect(increments).toEqual([500, 500, 100]);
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
