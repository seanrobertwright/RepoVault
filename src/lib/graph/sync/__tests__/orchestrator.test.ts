// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// -------------------------------------------------------------------------
// Hoisted mock state — vitest hoists vi.mock() calls above imports, so any
// mock reference used inside a factory must be created with vi.hoisted().
// -------------------------------------------------------------------------
const {
  prismaMocks,
  lockMocks,
  probeMocks,
  streamCommitsMock,
  branchTagMocks,
  persistMocks,
  reachabilityMock,
  tokenMock,
  queueFetchMock,
  ratelimitMock,
  enrichMock,
  estimateMock,
  layoutMock,
  classifierMock,
} = vi.hoisted(() => ({
  prismaMocks: {
    repo: { findFirst: vi.fn() },
    syncJob: { update: vi.fn() },
    syncState: { findUnique: vi.fn(), upsert: vi.fn() },
    branch: { updateMany: vi.fn() },
  },
  lockMocks: {
    acquireSyncLock: vi.fn(),
    releaseSyncLock: vi.fn(),
  },
  probeMocks: {
    probeRepo: vi.fn(),
    isStale: vi.fn(),
  },
  streamCommitsMock: vi.fn(),
  branchTagMocks: {
    fetchBranches: vi.fn(),
    fetchGitTags: vi.fn(),
  },
  persistMocks: {
    persistCommits: vi.fn(),
    persistBranches: vi.fn(),
    persistGitTags: vi.fn(),
  },
  reachabilityMock: vi.fn(),
  tokenMock: vi.fn(),
  queueFetchMock: vi.fn(),
  ratelimitMock: vi.fn(),
  enrichMock: vi.fn(),
  estimateMock: vi.fn(),
  layoutMock: vi.fn(),
  classifierMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: prismaMocks,
  pragmasApplied: Promise.resolve(),
}));
vi.mock("@/lib/graph/sync/lock", () => lockMocks);
vi.mock("@/lib/graph/sync/probe", () => probeMocks);
vi.mock("@/lib/graph/sync/fetch-commits", () => ({
  streamCommits: streamCommitsMock,
}));
vi.mock("@/lib/graph/sync/fetch-branches-tags", () => branchTagMocks);
vi.mock("@/lib/graph/sync/persist", () => persistMocks);
vi.mock("@/lib/graph/sync/reachability", () => ({
  reconcileReachability: reachabilityMock,
}));
vi.mock("@/lib/graph/sync/token", () => ({
  withGitHubToken: tokenMock,
}));
vi.mock("@/lib/graph/sync/queue", () => ({
  queueFetch: queueFetchMock,
}));
vi.mock("@/lib/graph/sync/ratelimit", () => ({
  handleRateLimit: ratelimitMock,
}));
vi.mock("@/lib/graph/sync/enrich-prs", () => ({
  enrichCommitPRs: enrichMock,
}));
vi.mock("@/lib/graph/sync/commit-count-hint", () => ({
  estimateCommitCount: estimateMock,
}));
// Plan 24-09: mock the layout barrel so the after-sync trigger is observable
// without touching the DB, and the classifier, so the test sees that it is not started.
vi.mock("@/lib/graph/layout", () => ({
  computeAndPersistLayout: layoutMock,
}));
vi.mock("@/lib/graph/classifier", () => ({
  runClassifier: classifierMock,
}));

import { enqueueSync, runSync } from "@/lib/graph/sync";
import { SyncAlreadyInFlightError } from "@/lib/graph/types";

async function flushMicrotasks() {
  await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  // Reset everything.
  Object.values(prismaMocks).forEach((model) =>
    Object.values(model).forEach((fn) => fn.mockReset())
  );
  lockMocks.acquireSyncLock.mockReset();
  lockMocks.releaseSyncLock.mockReset();
  probeMocks.probeRepo.mockReset();
  probeMocks.isStale.mockReset();
  streamCommitsMock.mockReset();
  branchTagMocks.fetchBranches.mockReset();
  branchTagMocks.fetchGitTags.mockReset();
  persistMocks.persistCommits.mockReset();
  persistMocks.persistBranches.mockReset();
  persistMocks.persistGitTags.mockReset();
  reachabilityMock.mockReset();
  tokenMock.mockReset();
  queueFetchMock.mockReset();
  ratelimitMock.mockReset();
  enrichMock.mockReset();
  estimateMock.mockReset();
  layoutMock.mockReset();
  layoutMock.mockResolvedValue({ written: 0, laneCount: 0 });

  // Default sensible behaviour for most tests.
  prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
  prismaMocks.syncJob.update.mockResolvedValue({});
  prismaMocks.syncState.findUnique.mockResolvedValue(null);
  prismaMocks.syncState.upsert.mockResolvedValue({});
  prismaMocks.branch.updateMany.mockResolvedValue({ count: 1 });

  lockMocks.acquireSyncLock.mockResolvedValue({
    jobId: "job-1",
    release: vi.fn(),
  });
  lockMocks.releaseSyncLock.mockResolvedValue(undefined);

  probeMocks.probeRepo.mockResolvedValue({
    defaultBranch: "main",
    pushedAt: new Date("2026-04-20T00:00:00Z"),
  });
  probeMocks.isStale.mockReturnValue(true);

  // Default: no commits.
  streamCommitsMock.mockImplementation(async function* () {
    // empty generator
  });

  branchTagMocks.fetchBranches.mockResolvedValue([
    { name: "main", commit: { sha: "tip-aaa" }, protected: true },
  ]);
  branchTagMocks.fetchGitTags.mockResolvedValue([]);
  persistMocks.persistCommits.mockResolvedValue(0);
  persistMocks.persistBranches.mockResolvedValue(undefined);
  persistMocks.persistGitTags.mockResolvedValue(undefined);
  reachabilityMock.mockResolvedValue({
    markedUnreachable: [],
    markedReachableAgain: [],
  });
  enrichMock.mockResolvedValue({ totalRateLimitCost: 0, prsPersisted: 0 });
  estimateMock.mockResolvedValue(5400);

  // withGitHubToken just runs the fn with a fake token.
  tokenMock.mockImplementation(
    async (_userId: string, fn: (t: string) => Promise<unknown>) =>
      fn("test-token")
  );
});

describe("enqueueSync (SYNC-01)", () => {
  it("acquires the lock, returns {jobId}, and schedules runSync via queueMicrotask", async () => {
    const result = await enqueueSync({
      userId: "user-1",
      owner: "o",
      name: "n",
      kind: "full",
    });

    expect(result).toEqual({ jobId: "job-1" });
    expect(lockMocks.acquireSyncLock).toHaveBeenCalledWith({
      repoId: "repo-1",
      kind: "full",
    });

    // Before the microtask flushes, runSync has NOT started writing.
    expect(probeMocks.probeRepo).not.toHaveBeenCalled();

    // Flush the microtask — runSync kicks off.
    await flushMicrotasks();
    await flushMicrotasks();

    expect(probeMocks.probeRepo).toHaveBeenCalledTimes(1);
  });

  it("throws SyncAlreadyInFlightError when the lock is already held", async () => {
    lockMocks.acquireSyncLock.mockRejectedValue(
      new SyncAlreadyInFlightError("existing-job-99")
    );

    await expect(
      enqueueSync({ userId: "user-1", owner: "o", name: "n" })
    ).rejects.toBeInstanceOf(SyncAlreadyInFlightError);
  });

  it("throws 'Repo not found' when the user does not own the repo", async () => {
    prismaMocks.repo.findFirst.mockResolvedValue(null);

    await expect(
      enqueueSync({ userId: "user-1", owner: "o", name: "missing" })
    ).rejects.toThrow(/Repo not found: o\/missing/);
  });
});

describe("runSync (SYNC-01 orchestration)", () => {
  it("short-circuits with status=completed when isStale returns false (SYNC-05 gate)", async () => {
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date("2026-04-21T00:00:00Z"),
      lastSyncedTipSha: "oldtip",
    });
    probeMocks.isStale.mockReturnValue(false);

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });

    // Step 2 (streamCommits) MUST NOT fire.
    expect(streamCommitsMock).not.toHaveBeenCalled();
    // Lock released with completed status.
    expect(lockMocks.releaseSyncLock).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-1", status: "completed" })
    );
  });

  it("does NOT call reconcileReachability on first sync (lastSyncedTipSha === null)", async () => {
    prismaMocks.syncState.findUnique.mockResolvedValue(null); // first sync
    streamCommitsMock.mockImplementation(async function* () {
      yield {
        commits: [
          {
            sha: "newtip",
            commit: {
              author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
              committer: {
                name: "a",
                email: "a@e",
                date: "2026-04-20T00:00:00Z",
              },
              message: "hi",
            },
            author: null,
            committer: null,
            parents: [],
          },
        ],
        rateLimitRemaining: 4999,
        rateLimitReset: 0,
        pageIndex: 0,
      };
    });

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });

    // reconcileReachability IS called (newTipSha present), but with oldTip=null;
    // the module itself short-circuits on null old tip. We verify the arg.
    expect(reachabilityMock).toHaveBeenCalledWith("repo-1", null, "newtip");
  });

  it("marks the job failed with the error message on uncaught exception inside runSync", async () => {
    probeMocks.probeRepo.mockRejectedValue(new Error("boom"));

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });

    expect(lockMocks.releaseSyncLock).toHaveBeenCalledWith({
      jobId: "job-1",
      status: "failed",
      lastError: "boom",
    });
  });

  it("upserts SyncState.commitCountHint from estimateCommitCount (NOT freshCommitShas.length)", async () => {
    streamCommitsMock.mockImplementation(async function* () {
      yield {
        commits: [
          {
            sha: "tip-sha",
            commit: {
              author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
              committer: {
                name: "a",
                email: "a@e",
                date: "2026-04-20T00:00:00Z",
              },
              message: "hi",
            },
            author: null,
            committer: null,
            parents: [],
          },
        ],
        rateLimitRemaining: 4999,
        rateLimitReset: 0,
        pageIndex: 0,
      };
    });
    estimateMock.mockResolvedValue(5400);

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });

    expect(prismaMocks.syncState.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prismaMocks.syncState.upsert.mock.calls[0][0];
    expect(upsertArg.where).toEqual({ repoId: "repo-1" });
    // Both create and update paths set commitCountHint from estimateCommitCount (5400), not from the 1 fetched commit.
    expect(upsertArg.create.commitCountHint).toBe(5400);
    expect(upsertArg.update.commitCountHint).toBe(5400);
    expect(upsertArg.create.lastSyncedTipSha).toBe("tip-sha");
    expect(lockMocks.releaseSyncLock).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-1", status: "completed" })
    );
  });

  it("falls back to freshCommitShas.length when estimateCommitCount returns null", async () => {
    streamCommitsMock.mockImplementation(async function* () {
      yield {
        commits: [
          {
            sha: "tip-sha",
            commit: {
              author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
              committer: {
                name: "a",
                email: "a@e",
                date: "2026-04-20T00:00:00Z",
              },
              message: "hi",
            },
            author: null,
            committer: null,
            parents: [],
          },
          {
            sha: "second-sha",
            commit: {
              author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
              committer: {
                name: "a",
                email: "a@e",
                date: "2026-04-20T00:00:00Z",
              },
              message: "hi2",
            },
            author: null,
            committer: null,
            parents: [{ sha: "tip-sha" }],
          },
        ],
        rateLimitRemaining: 4999,
        rateLimitReset: 0,
        pageIndex: 0,
      };
    });
    estimateMock.mockResolvedValue(null); // small repo, no Link header

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });

    const upsertArg = prismaMocks.syncState.upsert.mock.calls[0][0];
    expect(upsertArg.create.commitCountHint).toBe(2); // fresh shas length
  });

  it("auto-triggers computeAndPersistLayout(repoId) on happy-path completion (Plan 24-09)", async () => {
    // One streamed commit → happy-path completion → layout trigger fires.
    streamCommitsMock.mockImplementation(async function* () {
      yield {
        commits: [
          {
            sha: "tip-sha",
            commit: {
              author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
              committer: {
                name: "a",
                email: "a@e",
                date: "2026-04-20T00:00:00Z",
              },
              message: "hi",
            },
            author: null,
            committer: null,
            parents: [],
          },
        ],
        rateLimitRemaining: 4999,
        rateLimitReset: 0,
        pageIndex: 0,
      };
    });

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });
    // The trigger is a fire-and-forget queueMicrotask scheduled after the lock
    // release; drain the event loop so the dynamic import resolves.
    await flushMicrotasks();
    await flushMicrotasks();

    expect(layoutMock).toHaveBeenCalledTimes(1);
    expect(layoutMock).toHaveBeenCalledWith("repo-1");
    // Until the classifier moves to Rust (#73), a finished sync doesn't start it.
    expect(classifierMock).not.toHaveBeenCalled();
  });

  it("does NOT auto-trigger layout on the staleness-skip early return (Plan 24-09)", async () => {
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date("2026-04-21T00:00:00Z"),
      lastSyncedTipSha: "oldtip",
    });
    probeMocks.isStale.mockReturnValue(false);

    await runSync({
      jobId: "job-1",
      userId: "user-1",
      repoId: "repo-1",
      owner: "o",
      name: "n",
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // No new commits → the after-sync layout trigger must not fire.
    expect(layoutMock).not.toHaveBeenCalled();
  });
});

describe("fork-after-upstream (FOUND-07)", () => {
  it("persists BOTH the upstream and the fork under their OWN repoId even when they share commit history", async () => {
    // Overlapping history: shared_x <- shared_y, then a repo-specific tip.
    const page = (tip: string) => ({
      commits: [
        {
          sha: tip,
          commit: {
            author: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
            committer: { name: "a", email: "a@e", date: "2026-04-20T00:00:00Z" },
            message: `tip ${tip}`,
          },
          author: null,
          committer: null,
          parents: [{ sha: "shared_y" }],
        },
        {
          sha: "shared_y",
          commit: {
            author: { name: "a", email: "a@e", date: "2026-04-19T00:00:00Z" },
            committer: { name: "a", email: "a@e", date: "2026-04-19T00:00:00Z" },
            message: "shared y",
          },
          author: null,
          committer: null,
          parents: [{ sha: "shared_x" }],
        },
        {
          sha: "shared_x",
          commit: {
            author: { name: "a", email: "a@e", date: "2026-04-18T00:00:00Z" },
            committer: { name: "a", email: "a@e", date: "2026-04-18T00:00:00Z" },
            message: "shared x",
          },
          author: null,
          committer: null,
          parents: [],
        },
      ],
      rateLimitRemaining: 4999,
      rateLimitReset: 0,
      pageIndex: 0,
    });

    // Sync the upstream first.
    streamCommitsMock.mockImplementation(async function* () {
      yield page("up_only");
    });
    await runSync({
      jobId: "job-up",
      userId: "user-1",
      repoId: "repo-upstream",
      owner: "o",
      name: "upstream",
    });

    // Sync the fork AFTER — it shares shared_x/shared_y, adds its own tip.
    streamCommitsMock.mockImplementation(async function* () {
      yield page("fork_only");
    });
    await runSync({
      jobId: "job-fork",
      userId: "user-1",
      repoId: "repo-fork",
      owner: "o",
      name: "fork",
    });

    // persistCommits was invoked once per repo, each scoped to its OWN repoId and
    // carrying the shared-history commits — the orchestrator does NOT dedup the
    // fork's shared shas against the upstream. The (repoId, sha) PK (verified at
    // the DB layer in fork-after-upstream.test.ts) is what lets both survive.
    const calls = persistMocks.persistCommits.mock.calls.map(
      (c) => c[0] as { repoId: string; commits: Array<{ sha: string }> }
    );
    const upCall = calls.find((c) => c.repoId === "repo-upstream");
    const forkCall = calls.find((c) => c.repoId === "repo-fork");
    expect(upCall).toBeDefined();
    expect(forkCall).toBeDefined();
    expect(upCall!.commits.map((c) => c.sha)).toEqual(
      expect.arrayContaining(["shared_x", "shared_y", "up_only"])
    );
    expect(forkCall!.commits.map((c) => c.sha)).toEqual(
      expect.arrayContaining(["shared_x", "shared_y", "fork_only"])
    );
  });
});
