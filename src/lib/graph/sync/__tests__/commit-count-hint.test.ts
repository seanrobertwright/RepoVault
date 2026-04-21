// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type { CachedFetchResult } from "@/lib/github-cache";
import {
  parseLinkLastPage,
  estimateCommitCount,
} from "@/lib/graph/sync/commit-count-hint";

describe("parseLinkLastPage", () => {
  it("returns the page number from the rel=\"last\" entry", () => {
    const link =
      '<https://api.github.com/repositories/1/commits?per_page=1&page=2>; rel="next", ' +
      '<https://api.github.com/repositories/1/commits?per_page=1&page=54>; rel="last"';
    expect(parseLinkLastPage(link)).toBe(54);
  });

  it("also parses the rel=last entry when per_page comes after page", () => {
    const link = '<https://api.github.com/x?page=123&per_page=1>; rel="last"';
    expect(parseLinkLastPage(link)).toBe(123);
  });

  it("returns null when the header is absent", () => {
    expect(parseLinkLastPage(null)).toBeNull();
  });

  it("returns null when no rel=\"last\" entry is present (single-page repo)", () => {
    const link = '<https://api.github.com/x?page=2>; rel="next"';
    expect(parseLinkLastPage(link)).toBeNull();
  });
});

describe("estimateCommitCount", () => {
  it("probes /commits?per_page=1 and parses the Link rel=last page number", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      data: [{ sha: "aaa" }],
      rateLimitRemaining: 4999,
      rateLimitReset: 0,
      hasMore: true,
      link:
        '<https://api.github.com/repos/o/n/commits?per_page=1&sha=main&page=2>; rel="next", ' +
        '<https://api.github.com/repos/o/n/commits?per_page=1&sha=main&page=5400>; rel="last"',
    } satisfies CachedFetchResult);

    const result = await estimateCommitCount(
      {
        owner: "o",
        name: "n",
        defaultBranch: "main",
        token: "tok",
        userId: "user-1",
      },
      fetcher as unknown as typeof import("@/lib/github-cache").cachedGitHubFetch
    );

    expect(result).toBe(5400);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, token, userId] = fetcher.mock.calls[0];
    expect(url).toBe(
      "https://api.github.com/repos/o/n/commits?per_page=1&sha=main"
    );
    expect(token).toBe("tok");
    expect(userId).toBe("user-1");
  });

  it("returns null when the repo is small enough that GitHub omits the Link header", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      data: [{ sha: "aaa" }],
      rateLimitRemaining: 4999,
      rateLimitReset: 0,
      hasMore: false,
      link: null,
    } satisfies CachedFetchResult);

    const result = await estimateCommitCount(
      {
        owner: "o",
        name: "n",
        defaultBranch: "main",
        token: "tok",
        userId: "user-1",
      },
      fetcher as unknown as typeof import("@/lib/github-cache").cachedGitHubFetch
    );

    expect(result).toBeNull();
  });

  it("URL-encodes the defaultBranch when it contains slashes (e.g. release/1.0)", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      data: [],
      rateLimitRemaining: 4999,
      rateLimitReset: 0,
      hasMore: false,
      link: null,
    } satisfies CachedFetchResult);

    await estimateCommitCount(
      {
        owner: "o",
        name: "n",
        defaultBranch: "release/1.0",
        token: "tok",
        userId: "user-1",
      },
      fetcher as unknown as typeof import("@/lib/github-cache").cachedGitHubFetch
    );

    const [url] = fetcher.mock.calls[0];
    expect(url).toBe(
      "https://api.github.com/repos/o/n/commits?per_page=1&sha=release%2F1.0"
    );
  });
});
