// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted — use vi.hoisted to share references with the factories.
const { githubCacheMocks, graphqlSpy } = vi.hoisted(() => ({
  githubCacheMocks: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  graphqlSpy: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    githubCache: githubCacheMocks,
  },
  pragmasApplied: Promise.resolve(),
}));

vi.mock("octokit", () => {
  class FakeOctokit {
    constructor(_opts: unknown) {}
    graphql = graphqlSpy;
    static plugin(..._plugins: unknown[]) {
      return FakeOctokit;
    }
  }
  return { Octokit: FakeOctokit };
});
vi.mock("@octokit/plugin-paginate-graphql", () => ({ paginateGraphQL: () => ({}) }));

import {
  cachedGitHubGraphQL,
  cacheKey,
  __test,
} from "@/lib/graph/github-graphql-cache";

beforeEach(() => {
  __test.mem.clear();
  graphqlSpy.mockReset();
  githubCacheMocks.findUnique.mockReset();
  githubCacheMocks.upsert.mockReset();
  githubCacheMocks.findUnique.mockResolvedValue(null);
  githubCacheMocks.upsert.mockResolvedValue({});
});

describe("cacheKey (DATA-04)", () => {
  it("produces a graphql:<sha256> string", () => {
    const key = cacheKey("query Foo { rateLimit { cost } }", { a: 1, b: 2 });
    expect(key).toMatch(/^graphql:[0-9a-f]{64}$/);
  });

  it("is stable across variable key-order (sorted-keys JSON)", () => {
    const k1 = cacheKey("query Foo { rateLimit { cost } }", { a: 1, b: 2 });
    const k2 = cacheKey("query Foo { rateLimit { cost } }", { b: 2, a: 1 });
    expect(k1).toBe(k2);
  });

  it("is stable across whitespace-only differences (collapsed + trimmed)", () => {
    // /\s+/g → " " collapses runs of whitespace and trims — it does NOT
    // add/remove spaces around braces, because that would require a real
    // GraphQL parser. Plans/callers are expected to template queries
    // consistently; cosmetic whitespace (indentation, newlines, multiple
    // spaces) must not produce distinct cache entries.
    const k1 = cacheKey("query Foo { rateLimit { cost } }", { a: 1 });
    const k2 = cacheKey(
      "  query   Foo  {\n  rateLimit {\n    cost\n  }\n}  ",
      { a: 1 }
    );
    expect(k1).toBe(k2);
  });

  it("produces different keys for different queries", () => {
    const k1 = cacheKey("query Foo { rateLimit { cost } }", {});
    const k2 = cacheKey("query Bar { rateLimit { cost } }", {});
    expect(k1).not.toBe(k2);
  });
});

describe("cachedGitHubGraphQL (DATA-04)", () => {
  const rateLimit = {
    cost: 1,
    remaining: 4999,
    resetAt: "2026-04-20T12:00:00Z",
    nodeCount: 1,
  };
  const networkData = { viewer: { login: "octocat" }, rateLimit };

  it("returns fromCache=network on first call and writes to sqlite + memory", async () => {
    graphqlSpy.mockResolvedValueOnce(networkData);
    const result = await cachedGitHubGraphQL(
      "query Foo { viewer { login } rateLimit { cost remaining resetAt nodeCount } }",
      { x: 1 },
      "token",
      "user-1"
    );
    expect(result.fromCache).toBe("network");
    expect(result.data).toEqual(networkData);
    expect(result.rateLimitCost).toBe(1);
    expect(result.rateLimitRemaining).toBe(4999);
    expect(result.rateLimitResetAt).toBe(new Date(rateLimit.resetAt).getTime());
    expect(graphqlSpy).toHaveBeenCalledTimes(1);
    expect(githubCacheMocks.upsert).toHaveBeenCalledTimes(1);
  });

  it("returns fromCache=memory on the second call within STALE_MS (no extra fetch)", async () => {
    graphqlSpy.mockResolvedValueOnce(networkData);
    await cachedGitHubGraphQL("query Foo { rateLimit { cost } }", { x: 1 }, "t", "u");
    const second = await cachedGitHubGraphQL(
      "query Foo { rateLimit { cost } }",
      { x: 1 },
      "t",
      "u"
    );
    expect(second.fromCache).toBe("memory");
    expect(graphqlSpy).toHaveBeenCalledTimes(1); // still only first call
  });

  it("returns fromCache=sqlite when memory is cold but GithubCache row is fresh", async () => {
    const fresh = {
      url: "", // filled below
      etag: null,
      data: JSON.stringify({ data: networkData, rateLimit }),
      userId: "u",
      fetchedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    };
    const key = cacheKey("query Foo { rateLimit { cost } }", { x: 1 });
    fresh.url = key;
    githubCacheMocks.findUnique.mockResolvedValueOnce(fresh);

    const result = await cachedGitHubGraphQL(
      "query Foo { rateLimit { cost } }",
      { x: 1 },
      "t",
      "u"
    );
    expect(result.fromCache).toBe("sqlite");
    expect(result.data).toEqual(networkData);
    expect(graphqlSpy).not.toHaveBeenCalled();
  });

  it("never gives one user's cached response to another", async () => {
    const query = "query Private { rateLimit { cost } }";
    graphqlSpy.mockResolvedValueOnce(networkData).mockResolvedValueOnce(networkData);

    await cachedGitHubGraphQL(query, {}, "t1", "user-1");
    const other = await cachedGitHubGraphQL(query, {}, "t2", "user-2");

    expect(other.fromCache).toBe("network");
    const reads = githubCacheMocks.findUnique.mock.calls.map(([args]) => args.where);
    expect(reads.map((where) => where.userId)).toEqual(["user-1", "user-2"]);
    const writes = githubCacheMocks.upsert.mock.calls.map(([args]) => args.where);
    expect(writes).toEqual(reads);
    expect(writes[0].url).not.toBe(writes[1].url);
  });
});
