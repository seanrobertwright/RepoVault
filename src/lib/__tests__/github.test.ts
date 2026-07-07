import { describe, it, expect, vi, afterEach } from "vitest";
import { searchGitHubRepos, fetchTrendingByTimeWindow } from "@/lib/github";

// Epoch SECONDS (as GitHub's x-ratelimit-reset header reports it). The typed
// rate-limited result must forward this value untouched — the *1000 → ms
// conversion is the UI's responsibility (RESEARCH Pitfall 2), NOT the lib's.
const RESET_SECONDS = 1893456000;

/**
 * Minimal Response stand-in matching the surface githubFetch actually touches
 * (`ok`, `status`, `statusText`, `headers.get`, `json`). Avoids depending on a
 * particular global Response implementation across the node/jsdom boundary.
 */
function mockRes({
  status,
  headers = {},
  body,
}: {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}): Response {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: { get: (k: string) => lower[k.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

const REPO_FIXTURE = {
  id: 123,
  full_name: "octo/repo",
  name: "repo",
  owner: { login: "octo" },
  description: "a repo",
  html_url: "https://github.com/octo/repo",
  homepage: null,
  language: "TypeScript",
  stargazers_count: 100,
  forks_count: 10,
  open_issues_count: 2,
  archived: false,
  fork: false,
  pushed_at: "2026-01-01T00:00:00Z",
  topics: ["cli"],
};

function stubFetch(res: Response) {
  vi.stubGlobal("fetch", vi.fn(async () => res));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("searchGitHubRepos rate-limit contract", () => {
  it("returns a typed { ok:false, rateLimited:true, resetAt } on a 403 rate limit (NOT [])", async () => {
    stubFetch(
      mockRes({
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(RESET_SECONDS),
        },
        body: {},
      })
    );

    const result = await searchGitHubRepos("token", "react");

    expect(result).toEqual({
      ok: false,
      rateLimited: true,
      resetAt: RESET_SECONDS,
    });
  });

  it("returns { ok:true, repos } on the happy path", async () => {
    stubFetch(mockRes({ status: 200, body: { items: [REPO_FIXTURE] } }));

    const result = await searchGitHubRepos("token", "react");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.repos).toHaveLength(1);
      expect(result.repos[0].fullName).toBe("octo/repo");
    }
  });
});

describe("fetchTrendingByTimeWindow rate-limit contract", () => {
  it("returns a typed { ok:false, rateLimited:true, resetAt } on a 403 rate limit (NOT [])", async () => {
    stubFetch(
      mockRes({
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(RESET_SECONDS),
        },
        body: {},
      })
    );

    const result = await fetchTrendingByTimeWindow("token", {
      timeWindow: "week",
    });

    expect(result).toEqual({
      ok: false,
      rateLimited: true,
      resetAt: RESET_SECONDS,
    });
  });

  it("returns { ok:true, repos } on the happy path", async () => {
    stubFetch(mockRes({ status: 200, body: { items: [REPO_FIXTURE] } }));

    const result = await fetchTrendingByTimeWindow("token", {
      timeWindow: "week",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.repos).toHaveLength(1);
    }
  });
});
