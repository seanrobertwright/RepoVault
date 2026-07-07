// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import fixture from "@/__tests__/fixtures/github/associated-prs.json";

const { graphqlSpy, prMocks, prcMocks } = vi.hoisted(() => ({
  graphqlSpy: vi.fn(),
  prMocks: { upsert: vi.fn() },
  prcMocks: { upsert: vi.fn() },
}));

vi.mock("@/lib/graph/github-graphql-cache", () => ({
  cachedGitHubGraphQL: graphqlSpy,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    pullRequest: prMocks,
    pullRequestCommit: prcMocks,
  },
  pragmasApplied: Promise.resolve(),
}));

import { enrichCommitPRs, COMMIT_PR_QUERY } from "@/lib/graph/sync/enrich-prs";
import { queue, __resetQueueForTests } from "@/lib/graph/sync/queue";

beforeEach(() => {
  // FOUND-03: enrichment now routes through the shared p-queue; reset it so a
  // pause asserted in one test does not bleed into (and hang) the next.
  __resetQueueForTests();
  graphqlSpy.mockReset();
  prMocks.upsert.mockReset();
  prcMocks.upsert.mockReset();
  prMocks.upsert.mockImplementation(async ({ create }: { create: { number: number } }) => ({
    id: `pr-${create.number}`,
  }));
  prcMocks.upsert.mockResolvedValue({});
});

describe("COMMIT_PR_QUERY shape (Pitfall 4)", () => {
  it("embeds the mandatory rateLimit block", () => {
    expect(COMMIT_PR_QUERY).toContain(
      "rateLimit { cost remaining resetAt nodeCount }"
    );
  });

  it("uses associatedPullRequests(first: 1, ...)", () => {
    expect(COMMIT_PR_QUERY).toContain("associatedPullRequests(first: 1");
  });

  it("is exported as a named string constant for cache-hit debugging", () => {
    expect(typeof COMMIT_PR_QUERY).toBe("string");
    expect(COMMIT_PR_QUERY.length).toBeGreaterThan(0);
  });
});

describe("enrichCommitPRs (SYNC-04)", () => {
  it("persists PullRequest + PullRequestCommit rows from fixture data", async () => {
    const withPr = (fixture as Record<string, unknown>)["with-pr"];
    graphqlSpy.mockResolvedValue({
      data: withPr,
      rateLimitCost: 1,
      rateLimitRemaining: 4999,
      rateLimitResetAt: Date.now() + 3600_000,
      fromCache: "network",
    });

    const result = await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: ["aaaa000000000000000000000000000000000001"],
      token: "tok",
      userId: "user-1",
    });

    expect(result.prsPersisted).toBe(1);
    expect(result.totalRateLimitCost).toBe(1);
    expect(graphqlSpy).toHaveBeenCalledTimes(1);
    expect(graphqlSpy).toHaveBeenCalledWith(
      COMMIT_PR_QUERY,
      { owner: "o", name: "n", oid: "aaaa000000000000000000000000000000000001" },
      "tok",
      "user-1"
    );

    expect(prMocks.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prMocks.upsert.mock.calls[0][0];
    expect(upsertArg.where).toEqual({
      repoId_number: { repoId: "repo-1", number: 42 },
    });
    expect(upsertArg.create.state).toBe("merged"); // lowercased from MERGED
    expect(upsertArg.update.state).toBe("merged");
    expect(upsertArg.create.headSha).toBe(
      "aaaa000000000000000000000000000000000001"
    );

    expect(prcMocks.upsert).toHaveBeenCalledTimes(1);
    const prcArg = prcMocks.upsert.mock.calls[0][0];
    expect(prcArg.where).toEqual({
      prId_commitSha: {
        prId: "pr-42",
        commitSha: "aaaa000000000000000000000000000000000001",
      },
    });
  });

  it("no-ops cleanly when associatedPullRequests.nodes is empty", async () => {
    const noPr = (fixture as Record<string, unknown>)["no-pr"];
    graphqlSpy.mockResolvedValue({
      data: noPr,
      rateLimitCost: 1,
      rateLimitRemaining: 4998,
      rateLimitResetAt: Date.now() + 3600_000,
      fromCache: "network",
    });

    const result = await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: ["aaaa000000000000000000000000000000000002"],
      token: "tok",
      userId: "user-1",
    });

    expect(result.prsPersisted).toBe(0);
    expect(result.totalRateLimitCost).toBe(1);
    expect(prMocks.upsert).not.toHaveBeenCalled();
    expect(prcMocks.upsert).not.toHaveBeenCalled();
  });

  it("lowercases OPEN / CLOSED / MERGED states for the schema convention", async () => {
    // Build a minimal with-pr result keyed on state=OPEN.
    graphqlSpy.mockResolvedValue({
      data: {
        rateLimit: { cost: 1, remaining: 4999, resetAt: "2026-04-20T13:00:00Z", nodeCount: 1 },
        repository: {
          object: {
            oid: "cccc000000000000000000000000000000000003",
            associatedPullRequests: {
              nodes: [
                {
                  number: 7,
                  title: "Open PR",
                  state: "OPEN",
                  author: { login: "sean" },
                  baseRefName: "main",
                  headRefName: "feat/x",
                  url: "https://github.com/o/n/pull/7",
                  createdAt: "2026-04-20T00:00:00Z",
                  updatedAt: "2026-04-20T00:00:00Z",
                  mergedAt: null,
                  closedAt: null,
                  mergeCommit: null,
                },
              ],
            },
          },
        },
      },
      rateLimitCost: 1,
      rateLimitRemaining: 4999,
      rateLimitResetAt: Date.now() + 3600_000,
      fromCache: "network",
    });

    await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: ["cccc000000000000000000000000000000000003"],
      token: "tok",
      userId: "user-1",
    });

    const upsertArg = prMocks.upsert.mock.calls[0][0];
    expect(upsertArg.create.state).toBe("open");
    expect(upsertArg.create.mergeCommitSha).toBeNull();
    expect(upsertArg.create.closedAt).toBeNull();
    expect(upsertArg.create.mergedAt).toBeNull();
  });

  it("accumulates rate-limit cost across multiple SHAs", async () => {
    graphqlSpy
      .mockResolvedValueOnce({
        data: (fixture as Record<string, unknown>)["no-pr"],
        rateLimitCost: 1,
        rateLimitRemaining: 4999,
        rateLimitResetAt: 0,
        fromCache: "network",
      })
      .mockResolvedValueOnce({
        data: (fixture as Record<string, unknown>)["no-pr"],
        rateLimitCost: 1,
        rateLimitRemaining: 4998,
        rateLimitResetAt: 0,
        fromCache: "network",
      });

    const result = await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: [
        "aaaa000000000000000000000000000000000002",
        "aaaa000000000000000000000000000000000003",
      ],
      token: "tok",
      userId: "user-1",
    });

    expect(graphqlSpy).toHaveBeenCalledTimes(2);
    expect(result.totalRateLimitCost).toBe(2);
  });

  it("pauses the shared queue when GraphQL rate-limit remaining hits 0 (FOUND-03)", async () => {
    const pauseSpy = vi.spyOn(queue, "pause");
    graphqlSpy.mockResolvedValue({
      data: (fixture as Record<string, unknown>)["no-pr"],
      rateLimitCost: 1,
      rateLimitRemaining: 0, // budget exhausted → must pause the shared queue
      rateLimitResetAt: Date.now() + 3600_000,
      fromCache: "network",
    });

    await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: ["aaaa000000000000000000000000000000000009"],
      token: "tok",
      userId: "user-1",
    });

    // handleGraphQLRateLimit → pauseUntil → queue.pause() on remaining:0.
    expect(pauseSpy).toHaveBeenCalled();
    expect(queue.isPaused).toBe(true);

    pauseSpy.mockRestore();
  });

  it("does NOT pause the shared queue while GraphQL budget remains (FOUND-03)", async () => {
    const pauseSpy = vi.spyOn(queue, "pause");
    graphqlSpy.mockResolvedValue({
      data: (fixture as Record<string, unknown>)["no-pr"],
      rateLimitCost: 1,
      rateLimitRemaining: 4321, // budget healthy → no pause
      rateLimitResetAt: Date.now() + 3600_000,
      fromCache: "network",
    });

    await enrichCommitPRs({
      repoId: "repo-1",
      owner: "o",
      name: "n",
      commitShas: ["aaaa000000000000000000000000000000000010"],
      token: "tok",
      userId: "user-1",
    });

    expect(pauseSpy).not.toHaveBeenCalled();
    expect(queue.isPaused).toBe(false);

    pauseSpy.mockRestore();
  });
});
