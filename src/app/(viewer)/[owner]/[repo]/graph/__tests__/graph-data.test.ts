// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// T-24-01 / T-24-02: prove loadGraphData scopes EVERY Prisma read by userId so a
// crafted owner/name can never load another user's graph. jsdom is unnecessary
// (pure server logic) — run in the node env per RESEARCH Pitfall 5.
const { authMock, prismaMocks } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMocks: {
    repo: { findFirst: vi.fn() },
    commitLayout: { findMany: vi.fn() },
    commitParent: { findMany: vi.fn() },
    branch: { findMany: vi.fn() },
    gitTag: { findMany: vi.fn() },
    commitClassification: { findMany: vi.fn() },
    syncState: { findUnique: vi.fn() },
    userSettings: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: authMock,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: prismaMocks,
  pragmasApplied: Promise.resolve(),
}));

import { loadGraphData } from "../graph-data";

beforeEach(() => {
  prismaMocks.repo.findFirst.mockReset();
  prismaMocks.commitLayout.findMany.mockReset();
  prismaMocks.commitParent.findMany.mockReset();
  prismaMocks.branch.findMany.mockReset();
  prismaMocks.gitTag.findMany.mockReset();
  prismaMocks.commitClassification.findMany.mockReset();
  prismaMocks.syncState.findUnique.mockReset();
  prismaMocks.userSettings.findUnique.mockReset();
  // Default: never synced → lastSyncedAt null. Owned-repo tests override this.
  prismaMocks.syncState.findUnique.mockResolvedValue(null);
  // Default: AI explanations off (UserSettings default). Tests override as needed.
  prismaMocks.userSettings.findUnique.mockResolvedValue({
    enableAiExplanations: false,
  });
});

describe("loadGraphData ownership scoping (T-24-01)", () => {
  it("returns null for a repo the user does not own (crafted owner/name → no leak)", async () => {
    // A non-owned repo: the userId-scoped findFirst matches nothing.
    prismaMocks.repo.findFirst.mockResolvedValue(null);

    const result = await loadGraphData("someone", "private-repo", "userA");

    expect(result).toBeNull();
    // The ownership filter is present on the ONLY repo lookup.
    expect(prismaMocks.repo.findFirst).toHaveBeenCalledWith({
      where: { fullName: "someone/private-repo", userId: "userA" },
      select: { id: true },
    });
    // No commit/layout/branch/tag/classification rows are read for a non-owned repo.
    expect(prismaMocks.commitLayout.findMany).not.toHaveBeenCalled();
    expect(prismaMocks.commitParent.findMany).not.toHaveBeenCalled();
    expect(prismaMocks.branch.findMany).not.toHaveBeenCalled();
    expect(prismaMocks.gitTag.findMany).not.toHaveBeenCalled();
    expect(prismaMocks.commitClassification.findMany).not.toHaveBeenCalled();
  });

  it("returns null for a repo that does not exist", async () => {
    prismaMocks.repo.findFirst.mockResolvedValue(null);

    const result = await loadGraphData("nobody", "ghost", "userA");

    expect(result).toBeNull();
    expect(prismaMocks.commitLayout.findMany).not.toHaveBeenCalled();
  });

  it("returns layout data for an owned repo and scopes every read by repoId", async () => {
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    const dateA = new Date("2026-07-09T10:00:00Z");
    const dateB = new Date("2026-07-08T09:00:00Z");
    prismaMocks.commitLayout.findMany.mockResolvedValue([
      {
        commitSha: "aaa",
        laneIdx: 0,
        y: 0,
        commit: {
          unreachable: false,
          authorLogin: "octocat",
          authorName: "Octo Cat",
          message: "feat: add graph\n\nbody line",
          committedAt: dateA,
        },
      },
      {
        commitSha: "bbb",
        laneIdx: 1,
        y: 1,
        commit: {
          unreachable: true,
          authorLogin: null,
          authorName: "Ada Lovelace",
          message: "fix: bug",
          committedAt: dateB,
        },
      },
    ]);
    prismaMocks.commitParent.findMany.mockResolvedValue([
      { childSha: "aaa", parentSha: "bbb", parentIndex: 0 },
    ]);
    prismaMocks.branch.findMany.mockResolvedValue([
      { name: "main", headSha: "aaa", isDefault: true },
      { name: "feature/x", headSha: "bbb", isDefault: false },
    ]);
    prismaMocks.gitTag.findMany.mockResolvedValue([
      { name: "v1.0.0", targetSha: "aaa" },
    ]);
    prismaMocks.commitClassification.findMany.mockResolvedValue([
      {
        commitSha: "aaa",
        types: '["feat"]',
        domains: '["ui"]',
        explanation: "Adds the graph view.",
      },
    ]);
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      enableAiExplanations: true,
    });
    const lastIncrementalAt = new Date("2026-07-10T00:00:00Z");
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt,
      lastFullSyncAt: null,
    });

    const result = await loadGraphData("me", "my-repo", "userA");

    expect(result).not.toBeNull();
    expect(result!.positions).toEqual([
      { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
      { sha: "bbb", laneIdx: 1, row: 1, unreachable: true },
    ]);
    // fromLane/toLane resolved by joining shas through the positions map.
    expect(result!.edges).toEqual([
      { childSha: "aaa", parentSha: "bbb", parentIndex: 0, fromLane: 0, toLane: 1 },
    ]);
    expect(result!.laneCount).toBe(2);
    // Default-branch head sha threaded for the GRAPH-08 leftmost swap.
    expect(result!.defaultBranchHeadSha).toBe("aaa");
    // Branch + tag refs for chips (GRAPH-06/07).
    expect(result!.branches).toEqual([
      { name: "main", headSha: "aaa", isDefault: true },
      { name: "feature/x", headSha: "bbb", isDefault: false },
    ]);
    expect(result!.tags).toEqual([{ name: "v1.0.0", targetSha: "aaa" }]);
    // Per-commit author + classification + tooltip meta (GRAPH-09/10/15, DRAWER-03/07).
    expect(result!.commitMeta).toEqual([
      {
        sha: "aaa",
        authorLogin: "octocat",
        authorName: "Octo Cat",
        types: '["feat"]',
        domains: '["ui"]',
        explanation: "Adds the graph view.",
        subject: "feat: add graph",
        committedAt: dateA.getTime(),
      },
      {
        sha: "bbb",
        authorLogin: null,
        authorName: "Ada Lovelace",
        types: null,
        domains: null,
        explanation: null,
        subject: "fix: bug",
        committedAt: dateB.getTime(),
      },
    ]);
    // Viewer AI-explanation preference threaded for the drawer's gated section.
    expect(result!.aiExplanationsEnabled).toBe(true);

    // Every read after the ownership lookup is scoped to that repo's id.
    expect(prismaMocks.repo.findFirst).toHaveBeenCalledWith({
      where: { fullName: "me/my-repo", userId: "userA" },
      select: { id: true },
    });
    const layoutCall = prismaMocks.commitLayout.findMany.mock.calls[0][0];
    expect(layoutCall.where).toEqual({ repoId: "repo-1" });
    const parentCall = prismaMocks.commitParent.findMany.mock.calls[0][0];
    expect(parentCall.where).toEqual({ repoId: "repo-1" });
    // Every decoration lookup is repoId-scoped (no cross-repo read, T-24-03-04).
    expect(prismaMocks.branch.findMany.mock.calls[0][0].where).toEqual({ repoId: "repo-1" });
    expect(prismaMocks.gitTag.findMany.mock.calls[0][0].where).toEqual({ repoId: "repo-1" });
    expect(prismaMocks.commitClassification.findMany.mock.calls[0][0].where).toEqual({
      repoId: "repo-1",
    });
    expect(prismaMocks.syncState.findUnique.mock.calls[0][0].where).toEqual({
      repoId: "repo-1",
    });
    // lastSyncedAt is the SyncState timestamp as epoch ms (D-04 staleness gate).
    expect(result!.lastSyncedAt).toBe(lastIncrementalAt.getTime());
  });

  it("omits an edge whose endpoint sha is missing from positions (no throw)", async () => {
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.commitLayout.findMany.mockResolvedValue([
      {
        commitSha: "aaa",
        laneIdx: 0,
        y: 0,
        commit: {
          unreachable: false,
          authorLogin: null,
          authorName: "A",
          message: "init",
          committedAt: new Date("2026-07-01T00:00:00Z"),
        },
      },
    ]);
    prismaMocks.commitParent.findMany.mockResolvedValue([
      // parent "zzz" was never laid out (boundary slice) → edge dropped.
      { childSha: "aaa", parentSha: "zzz", parentIndex: 0 },
    ]);
    prismaMocks.branch.findMany.mockResolvedValue([]);
    prismaMocks.gitTag.findMany.mockResolvedValue([]);
    prismaMocks.commitClassification.findMany.mockResolvedValue([]);

    const result = await loadGraphData("me", "my-repo", "userA");

    expect(result!.edges).toEqual([]);
  });
});
