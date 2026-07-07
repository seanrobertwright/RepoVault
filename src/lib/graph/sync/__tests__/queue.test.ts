// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { fetchSpy, graphqlSpy, updateManySpy, MockGitHubCacheError } = vi.hoisted(
  () => {
    class MockGitHubCacheError extends Error {
      constructor(
        message: string,
        public status: number,
        public rateLimitReset?: number
      ) {
        super(message);
        this.name = "GitHubCacheError";
      }
    }

    return {
      fetchSpy: vi.fn(),
      graphqlSpy: vi.fn(),
      updateManySpy: vi.fn().mockResolvedValue({ count: 0 }),
      MockGitHubCacheError,
    };
  }
);

vi.mock("@/lib/github-cache", () => ({
  cachedGitHubFetch: fetchSpy,
  GitHubCacheError: MockGitHubCacheError,
}));

vi.mock("@/lib/graph/github-graphql-cache", () => ({
  cachedGitHubGraphQL: graphqlSpy,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    syncJob: {
      updateMany: updateManySpy,
    },
  },
}));

import {
  queue,
  queueFetch,
  queueGraphQL,
  pauseUntil,
  __resetQueueForTests,
} from "@/lib/graph/sync/queue";

beforeEach(() => {
  __resetQueueForTests();
  fetchSpy.mockReset();
  graphqlSpy.mockReset();
  updateManySpy.mockClear();
  updateManySpy.mockResolvedValue({ count: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  __resetQueueForTests();
});

describe("shared p-queue singleton (SYNC-11)", () => {
  it("caps concurrency at 4", async () => {
    let inFlight = 0;
    let peak = 0;

    const tasks = Array.from({ length: 10 }, () =>
      queue.add(async () => {
        inFlight++;
        if (inFlight > peak) peak = inFlight;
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

  it("pauses, records lastError, and re-enqueues once on a REST 429", async () => {
    const resetSeconds = Math.floor(Date.now() / 1000);
    fetchSpy
      .mockRejectedValueOnce(
        new MockGitHubCacheError("rate limited", 429, resetSeconds)
      )
      .mockResolvedValueOnce({
        data: { ok: true },
        rateLimitRemaining: 4999,
        rateLimitReset: resetSeconds,
        hasMore: false,
        link: null,
      });

    const result = await queueFetch("https://api.github.com/x", "tok", "user-1");

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.data).toEqual({ ok: true });
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "running" },
        data: { lastError: expect.stringMatching(/^Rate limited, resuming at/) },
      })
    );
  });

  it("extends an existing pause to the later reset", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-07T12:00:00Z"));

    const startSpy = vi.spyOn(queue, "start");
    pauseUntil(Date.now() + 1_000);
    pauseUntil(Date.now() + 60_000);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(startSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(59_000);
    expect(startSpy).toHaveBeenCalledTimes(1);

    startSpy.mockRestore();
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