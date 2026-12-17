// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { accountMocks } = vi.hoisted(() => ({
  accountMocks: {
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  // An always-empty database cache, so every request goes to the network.
  prisma: {
    account: accountMocks,
    githubCache: { findUnique: async () => null, upsert: async () => ({}) },
  },
  pragmasApplied: Promise.resolve(),
}));

import { withGitHubToken, refreshGitHubToken } from "@/lib/graph/sync/token";
import { cachedGitHubFetch } from "@/lib/github-cache";
import { GitHubUnauthorizedError } from "@/lib/graph/types";

const originalEnv = { ...process.env };

beforeEach(() => {
  accountMocks.findFirst.mockReset();
  accountMocks.update.mockReset();
  accountMocks.update.mockResolvedValue({});
  accountMocks.updateMany.mockReset();
  accountMocks.updateMany.mockResolvedValue({ count: 1 });
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  process.env.GITHUB_ID = "test-client-id";
  process.env.GITHUB_SECRET = "test-client-secret";
});

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...originalEnv };
});

describe("withGitHubToken (SYNC-09)", () => {
  it("resolves the access_token and calls fn exactly once on success", async () => {
    accountMocks.findFirst.mockResolvedValue({
      id: "acc-1",
      access_token: "at-1",
      refresh_token: "rt-1",
    });

    const fn = vi.fn().mockResolvedValue("result");
    const out = await withGitHubToken("user-1", fn);

    expect(out).toBe("result");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("at-1");
    expect(accountMocks.update).not.toHaveBeenCalled();
  });

  it("refreshes on 401, updates Account, retries once with new token", async () => {
    accountMocks.findFirst.mockResolvedValue({
      id: "acc-1",
      access_token: "at-1",
      refresh_token: "rt-1",
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "at-2",
          refresh_token: "rt-2",
          expires_in: 28800,
          token_type: "bearer",
          scope: "repo",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const fn = vi
      .fn()
      .mockRejectedValueOnce(new GitHubUnauthorizedError())
      .mockResolvedValueOnce("ok");

    const out = await withGitHubToken("user-1", fn);

    expect(out).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0][0]).toBe("at-1");
    expect(fn.mock.calls[1][0]).toBe("at-2");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://github.com/login/oauth/access_token");
    expect((init as RequestInit).method).toBe("POST");

    expect(accountMocks.update).toHaveBeenCalledTimes(1);
    const updateArg = accountMocks.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: "acc-1" });
    expect(updateArg.data.access_token).toBe("at-2");
    expect(updateArg.data.refresh_token).toBe("rt-2");
    expect(typeof updateArg.data.expires_at).toBe("number");
  });

  it("refreshes when the REST path (cachedGitHubFetch) throws on 401 and retries (FOUND-02)", async () => {
    accountMocks.findFirst.mockResolvedValue({
      id: "acc-1",
      access_token: "at-1",
      refresh_token: "rt-1",
    });

    let apiCalls = 0;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        // OAuth refresh endpoint hit by refreshGitHubToken.
        if (url.includes("login/oauth/access_token")) {
          return new Response(
            JSON.stringify({
              access_token: "at-2",
              refresh_token: "rt-2",
              expires_in: 28_800,
              token_type: "bearer",
              scope: "repo",
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        // GitHub REST call: 401 the first time (stale token), 200 after refresh.
        apiCalls++;
        if (apiCalls === 1) {
          return new Response("bad credentials", {
            status: 401,
            statusText: "Unauthorized",
          });
        }
        return new Response(JSON.stringify([{ sha: "c1" }]), {
          status: 200,
          headers: { "content-type": "application/json", etag: 'W/"e1"' },
        });
      });

    const out = await withGitHubToken("user-1", (token) =>
      cachedGitHubFetch(
        "https://api.github.com/repos/o/r/commits#found02-fixture",
        token,
        "user-1"
      )
    );

    expect(out.data).toEqual([{ sha: "c1" }]);
    // The REST call was retried after the refresh (2 API hits total).
    expect(apiCalls).toBe(2);
    // The OAuth refresh endpoint was invoked.
    expect(
      fetchSpy.mock.calls.some((c) =>
        String(c[0]).includes("login/oauth/access_token")
      )
    ).toBe(true);
    // GitHub refused the old token, so it was forgotten before the refresh replaced it.
    expect(accountMocks.updateMany).toHaveBeenCalledWith({
      where: { provider: "github", access_token: "at-1" },
      data: { access_token: null },
    });
    // Account row updated with the refreshed token.
    expect(accountMocks.update).toHaveBeenCalledTimes(1);
    expect(accountMocks.update.mock.calls[0][0].data.access_token).toBe("at-2");
  });

  it("bubbles 401 unchanged when refresh_token is missing", async () => {
    accountMocks.findFirst.mockResolvedValue({
      id: "acc-1",
      access_token: "at-1",
      refresh_token: null,
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const err = new GitHubUnauthorizedError();
    const fn = vi.fn().mockRejectedValue(err);

    await expect(withGitHubToken("user-1", fn)).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(accountMocks.update).not.toHaveBeenCalled();
  });

  it("propagates non-401 errors without touching Account", async () => {
    accountMocks.findFirst.mockResolvedValue({
      id: "acc-1",
      access_token: "at-1",
      refresh_token: "rt-1",
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const fn = vi.fn().mockRejectedValue(new Error("boom"));

    await expect(withGitHubToken("user-1", fn)).rejects.toThrow("boom");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(accountMocks.update).not.toHaveBeenCalled();
  });

  it("throws 'No GitHub account linked' when Account is missing", async () => {
    accountMocks.findFirst.mockResolvedValue(null);
    const fn = vi.fn();
    await expect(withGitHubToken("user-1", fn)).rejects.toThrow(
      "No GitHub account linked"
    );
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("refreshGitHubToken", () => {
  it("POSTs form-encoded body with grant_type=refresh_token", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "new-at" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const out = await refreshGitHubToken("rt-1");
    expect(out.access_token).toBe("new-at");
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://github.com/login/oauth/access_token");
    const body = String((init as RequestInit).body);
    expect(body).toContain("grant_type=refresh_token");
    expect(body).toContain("refresh_token=rt-1");
    expect(body).toContain("client_id=test-client-id");
  });

  it("falls back to GITHUB_CLIENT_ID/SECRET when GITHUB_ID/SECRET are unset", async () => {
    delete process.env.GITHUB_ID;
    delete process.env.GITHUB_SECRET;
    process.env.GITHUB_CLIENT_ID = "legacy-id";
    process.env.GITHUB_CLIENT_SECRET = "legacy-secret";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "new-at" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const out = await refreshGitHubToken("rt-1");
    expect(out.access_token).toBe("new-at");
    const body = String((fetchSpy.mock.calls[0][1] as RequestInit).body);
    expect(body).toContain("client_id=legacy-id");
    expect(body).toContain("client_secret=legacy-secret");
  });

  it("throws when the response contains an error field", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "bad_refresh_token" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    await expect(refreshGitHubToken("rt-1")).rejects.toThrow(
      "bad_refresh_token"
    );
  });
});
