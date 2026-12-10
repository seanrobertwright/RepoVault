// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { githubCacheMocks } = vi.hoisted(() => ({
  githubCacheMocks: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { githubCache: githubCacheMocks },
  pragmasApplied: Promise.resolve(),
}));

import { cachedGitHubFetch } from "@/lib/github-cache";

beforeEach(() => {
  githubCacheMocks.findUnique.mockReset();
  githubCacheMocks.upsert.mockReset();
  githubCacheMocks.upsert.mockResolvedValue({});
});

describe("SQLite cache tier restart rehydration (FOUND-01)", () => {
  it("rehydrates the REAL hasMore/link/rate-limit from GithubCache after a process restart", async () => {
    // Fresh module → empty in-memory LRU, exactly like a cold process. The
    // only surviving state is the persisted GithubCache row.
    const url =
      "https://api.github.com/repos/o/r/commits?per_page=100&page=1#restart-fixture";
    const now = Date.now();
    const linkHeader =
      '<https://api.github.com/repos/o/r/commits?per_page=100&page=2>; rel="next"';

    githubCacheMocks.findUnique.mockResolvedValue({
      url,
      etag: 'W/"abc"',
      data: JSON.stringify([{ sha: "c1" }]),
      userId: "user-1",
      fetchedAt: new Date(now - 1_000), // recent → within the 5-min STALE window
      expiresAt: new Date(now + 60_000), // not expired
      hasMore: true,
      link: linkHeader,
      rateLimitRemaining: 4321,
      rateLimitReset: 1_699_999_999,
    });

    const result = await cachedGitHubFetch(url, "tok", "user-1");

    // The bug this locks in: the old checkSqliteCache hardcoded
    // hasMore:false / link:null, so a sync resumed after a restart would
    // "complete" a truncated 100-commit graph. Assert the persisted values.
    expect(result.hasMore).toBe(true);
    expect(result.link).toBe(linkHeader);
    expect(result.rateLimitRemaining).toBe(4321);
    expect(result.rateLimitReset).toBe(1_699_999_999);
    expect(result.data).toEqual([{ sha: "c1" }]);
    // Served entirely from the SQLite tier — no network round-trip.
    expect(githubCacheMocks.findUnique).toHaveBeenCalledWith({
      where: { url: `user:user-1:${url}`, userId: "user-1" },
    });
  });
});

describe("one user's cached response is never given to another", () => {
  const respondWith = (...bodies: unknown[]) => {
    const spy = vi.spyOn(globalThis, "fetch");
    for (const body of bodies) {
      spy.mockResolvedValueOnce(
        new Response(JSON.stringify(body), { headers: { etag: 'W/"e"' } })
      );
    }
    return spy;
  };

  beforeEach(() => githubCacheMocks.findUnique.mockResolvedValue(null));
  afterEach(() => vi.restoreAllMocks());

  it("in memory", async () => {
    const url = "https://api.github.com/repos/o/private#memory";
    const fetchSpy = respondWith({ for: "user-1" }, { for: "user-2" });

    const first = await cachedGitHubFetch(url, "tok-1", "user-1");
    const second = await cachedGitHubFetch(url, "tok-2", "user-2");
    const again = await cachedGitHubFetch(url, "tok-1", "user-1");

    expect(first.data).toEqual({ for: "user-1" });
    expect(second.data).toEqual({ for: "user-2" });
    expect(again.data).toEqual({ for: "user-1" });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // The second user's request must not carry the first user's ETag either.
    expect(fetchSpy.mock.calls[1][1]?.headers).not.toHaveProperty("If-None-Match");
  });

  it("in the database", async () => {
    const url = "https://api.github.com/repos/o/private#database";
    respondWith({ for: "user-1" }, { for: "user-2" });

    await cachedGitHubFetch(url, "tok-1", "user-1");
    await cachedGitHubFetch(url, "tok-2", "user-2");

    const written = githubCacheMocks.upsert.mock.calls.map(([args]) => args);
    expect(written.map((args) => args.where.userId)).toEqual(["user-1", "user-2"]);
    expect(written[0].where.url).not.toBe(written[1].where.url);
  });
});
