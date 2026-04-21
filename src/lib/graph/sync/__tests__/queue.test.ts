// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchSpy, graphqlSpy } = vi.hoisted(() => ({
  fetchSpy: vi.fn(),
  graphqlSpy: vi.fn(),
}));

vi.mock("@/lib/github-cache", () => ({
  cachedGitHubFetch: fetchSpy,
}));

vi.mock("@/lib/graph/github-graphql-cache", () => ({
  cachedGitHubGraphQL: graphqlSpy,
}));

import {
  queue,
  queueFetch,
  queueGraphQL,
  __resetQueueForTests,
} from "@/lib/graph/sync/queue";

beforeEach(() => {
  __resetQueueForTests();
  fetchSpy.mockReset();
  graphqlSpy.mockReset();
});

describe("shared p-queue singleton (SYNC-11)", () => {
  it("caps concurrency at 4", async () => {
    let inFlight = 0;
    let peak = 0;

    const tasks = Array.from({ length: 10 }, () =>
      queue.add(async () => {
        inFlight++;
        if (inFlight > peak) peak = inFlight;
        // Yield so other tasks can start.
        await new Promise((r) => setImmediate(r));
        inFlight--;
      })
    );

    await Promise.all(tasks);
    expect(peak).toBe(4);
    expect(inFlight).toBe(0);
  });

  it("drains size + pending to 0 after all tasks resolve", async () => {
    const tasks = Array.from({ length: 10 }, () =>
      queue.add(async () => {
        await new Promise((r) => setImmediate(r));
      })
    );
    await Promise.all(tasks);
    expect(queue.size).toBe(0);
    expect(queue.pending).toBe(0);
  });

  it("queueFetch delegates to cachedGitHubFetch through the queue", async () => {
    fetchSpy.mockResolvedValue({
      data: { ok: true },
      rateLimitRemaining: 4999,
      rateLimitReset: 0,
      hasMore: false,
      link: null,
    });
    const result = await queueFetch("https://api.github.com/x", "tok", "user-1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.github.com/x",
      "tok",
      "user-1"
    );
    expect(result.data).toEqual({ ok: true });
  });

  it("queueGraphQL delegates to cachedGitHubGraphQL through the queue", async () => {
    graphqlSpy.mockResolvedValue({
      data: { viewer: { login: "sean" } },
      rateLimitCost: 1,
      rateLimitRemaining: 4999,
      rateLimitResetAt: Date.now() + 60_000,
      fromCache: "network",
    });
    const result = await queueGraphQL(
      "query { viewer { login } }",
      { x: 1 },
      "tok",
      "user-1"
    );
    expect(graphqlSpy).toHaveBeenCalledTimes(1);
    expect(graphqlSpy).toHaveBeenCalledWith(
      "query { viewer { login } }",
      { x: 1 },
      "tok",
      "user-1"
    );
    expect(result.data).toEqual({ viewer: { login: "sean" } });
  });
});
