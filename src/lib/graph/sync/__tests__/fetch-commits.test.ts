// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CachedFetchResult } from "@/lib/github-cache";
import { streamCommits } from "@/lib/graph/sync/fetch-commits";

const FX = join(process.cwd(), "src", "__tests__", "fixtures", "github");
const page1 = JSON.parse(readFileSync(join(FX, "commits-page-1.json"), "utf8"));
const page2 = JSON.parse(readFileSync(join(FX, "commits-page-2.json"), "utf8"));
const page3 = JSON.parse(readFileSync(join(FX, "commits-page-3.json"), "utf8"));

function ok(data: unknown, hasMore: boolean): CachedFetchResult {
  return { data, hasMore, rateLimitRemaining: 4999, rateLimitReset: 1_800_000_000, link: null };
}

describe("streamCommits (SYNC-02 REST pagination)", () => {
  it("paginates per_page=100 and stops after the commit cap", async () => {
    // 3 pages in the fixture; cap=250 → page1(100) + page2(100) + 50 from page3
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(page1, true))
      .mockResolvedValueOnce(ok(page2, true))
      .mockResolvedValueOnce(ok(page3, false));

    const collected: string[] = [];
    for await (const p of streamCommits(
      { owner: "o", name: "n", defaultBranch: "main", token: "t", userId: "u", opts: { cap: 250 } },
      fetcher
    )) {
      for (const c of p.commits) collected.push(c.sha);
    }

    expect(collected.length).toBe(250);
    // Order is preserved across pages — first sha from page1, last sha from slice of page3.
    expect(collected[0]).toBe(page1[0].sha);
    expect(collected[99]).toBe(page1[99].sha);
    expect(collected[100]).toBe(page2[0].sha);
    expect(collected[249]).toBe(page3[49].sha);
    // After slicing page3 we must NOT request page4 — exactly 3 fetches.
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("stops when fetcher returns an empty page even if hasMore would permit continuation", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(page1, true))
      .mockResolvedValueOnce(ok([], true));

    let count = 0;
    for await (const p of streamCommits(
      { owner: "o", name: "n", defaultBranch: "main", token: "t", userId: "u", opts: { cap: 500 } },
      fetcher
    )) {
      count += p.commits.length;
    }
    expect(count).toBe(100);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("URL-encodes the defaultBranch and the `since` ISO timestamp", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok([], false));

    const gen = streamCommits(
      {
        owner: "o",
        name: "n",
        defaultBranch: "feature/branch name",
        token: "t",
        userId: "u",
        opts: { cap: 100, since: "2026-04-01T00:00:00Z" },
      },
      fetcher
    );
    // Drive the generator once.
    await gen.next();

    const calledUrl = (fetcher.mock.calls[0]?.[0] ?? "") as string;
    expect(calledUrl).toContain("per_page=100");
    expect(calledUrl).toContain("sha=feature%2Fbranch%20name");
    expect(calledUrl).toContain("since=2026-04-01T00%3A00%3A00Z");
  });

  it("stops after first page when hasMore=false", async () => {
    const fetcher = vi
      .fn<typeof import("@/lib/github-cache").cachedGitHubFetch>()
      .mockResolvedValueOnce(ok(page1, false));

    let pages = 0;
    for await (const _p of streamCommits(
      { owner: "o", name: "n", defaultBranch: "main", token: "t", userId: "u", opts: { cap: 2000 } },
      fetcher
    )) {
      pages++;
    }
    expect(pages).toBe(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
