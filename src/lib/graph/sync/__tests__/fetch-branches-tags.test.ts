// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CachedFetchResult } from "@/lib/github-cache";
import { fetchBranches, fetchGitTags } from "@/lib/graph/sync/fetch-branches-tags";
import { probeRepo, isStale } from "@/lib/graph/sync/probe";

const FX = join(process.cwd(), "src", "__tests__", "fixtures", "github");
const branches = JSON.parse(readFileSync(join(FX, "branches.json"), "utf8"));
const tags = JSON.parse(readFileSync(join(FX, "tags.json"), "utf8"));
const repo = JSON.parse(readFileSync(join(FX, "repo.json"), "utf8"));

function ok(data: unknown, hasMore: boolean): CachedFetchResult {
  return { data, hasMore, rateLimitRemaining: 4999, rateLimitReset: 1_800_000_000, link: null };
}

describe("fetchBranches (SYNC-03)", () => {
  it("paginates until hasMore=false and returns a flat GitHubBranch[] in fetch order", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(branches, true))
      .mockResolvedValueOnce(ok([{ name: "stale", commit: { sha: "deadbeef" }, protected: false }], false));

    const result = await fetchBranches({ owner: "o", name: "n", token: "t", userId: "u" }, fetcher);
    expect(result.length).toBe(3);
    expect(result[0].name).toBe("main");
    expect(result[2].name).toBe("stale");
    expect(fetcher).toHaveBeenCalledTimes(2);
    // URL shape sanity — per_page + incrementing page param.
    expect((fetcher.mock.calls[0]?.[0] as string)).toContain("/branches?per_page=100&page=1");
    expect((fetcher.mock.calls[1]?.[0] as string)).toContain("&page=2");
  });

  it("returns [] and stops when the first page is empty", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok([], true));
    const result = await fetchBranches({ owner: "o", name: "n", token: "t", userId: "u" }, fetcher);
    expect(result).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("fetchGitTags (SYNC-03)", () => {
  it("paginates /tags similarly", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(tags, false));
    const result = await fetchGitTags({ owner: "o", name: "n", token: "t", userId: "u" }, fetcher);
    expect(result.length).toBe(1);
    expect(result[0].name).toBe("v1.0.0");
    expect((fetcher.mock.calls[0]?.[0] as string)).toContain("/tags?per_page=100&page=1");
  });
});

describe("probeRepo + isStale (SYNC-05)", () => {
  it("probeRepo returns {defaultBranch, pushedAt} parsed from the REST response", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(repo, false));
    const probe = await probeRepo({ owner: "o", name: "n", token: "t", userId: "u" }, fetcher);
    expect(probe.defaultBranch).toBe("main");
    expect(probe.pushedAt.toISOString()).toBe("2026-04-18T12:00:00.000Z");
    expect((fetcher.mock.calls[0]?.[0] as string)).toBe("https://api.github.com/repos/o/n");
  });

  it("isStale returns true for first sync (lastIncrementalAt=null)", () => {
    expect(isStale({ lastIncrementalAt: null }, new Date("2026-04-18T12:00:00Z"))).toBe(true);
  });

  it("isStale returns true when pushed_at is newer than lastIncrementalAt", () => {
    const state = { lastIncrementalAt: new Date("2026-04-17T00:00:00Z") };
    expect(isStale(state, new Date("2026-04-18T00:00:00Z"))).toBe(true);
  });

  it("isStale returns false when pushed_at is not newer than lastIncrementalAt", () => {
    const state = { lastIncrementalAt: new Date("2026-04-18T00:00:00Z") };
    expect(isStale(state, new Date("2026-04-17T00:00:00Z"))).toBe(false);
    // Equal timestamps are also not stale.
    expect(isStale(state, new Date("2026-04-18T00:00:00Z"))).toBe(false);
  });
});
