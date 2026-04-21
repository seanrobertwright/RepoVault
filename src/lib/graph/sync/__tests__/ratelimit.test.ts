// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  handleRateLimit,
  handleGraphQLRateLimit,
  parseRetryAfterMs,
  isRateLimited,
} from "@/lib/graph/sync/ratelimit";
import { queue, __resetQueueForTests } from "@/lib/graph/sync/queue";
import { GitHubRateLimitedError } from "@/lib/graph/types";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-04-20T00:00:00Z"));
  __resetQueueForTests();
});

afterEach(() => {
  __resetQueueForTests();
  vi.useRealTimers();
});

describe("handleRateLimit (SYNC-10 REST)", () => {
  it("pauses the queue and auto-resumes at reset when remaining=0", () => {
    const resetSec = Math.floor((Date.now() + 60_000) / 1000);
    const paused = handleRateLimit({
      rateLimitRemaining: 0,
      rateLimitReset: resetSec,
    });
    expect(paused).toBe(true);
    expect(queue.isPaused).toBe(true);

    vi.advanceTimersByTime(60_000);
    expect(queue.isPaused).toBe(false);
  });

  it("is a no-op when remaining > 0", () => {
    const paused = handleRateLimit({
      rateLimitRemaining: 4000,
      rateLimitReset: Math.floor(Date.now() / 1000) + 60,
    });
    expect(paused).toBe(false);
    expect(queue.isPaused).toBe(false);
  });
});

describe("handleGraphQLRateLimit (SYNC-10 GraphQL)", () => {
  it("pauses the queue using epoch-ms resetAt", () => {
    const paused = handleGraphQLRateLimit({
      rateLimitRemaining: 0,
      rateLimitResetAt: Date.now() + 60_000,
    });
    expect(paused).toBe(true);
    expect(queue.isPaused).toBe(true);

    vi.advanceTimersByTime(60_000);
    expect(queue.isPaused).toBe(false);
  });

  it("is a no-op when remaining > 0", () => {
    const paused = handleGraphQLRateLimit({
      rateLimitRemaining: 4000,
      rateLimitResetAt: Date.now() + 60_000,
    });
    expect(paused).toBe(false);
    expect(queue.isPaused).toBe(false);
  });
});

describe("parseRetryAfterMs", () => {
  it("parses integer delta-seconds to ms", () => {
    expect(parseRetryAfterMs("60")).toBe(60_000);
    expect(parseRetryAfterMs("0")).toBe(0);
  });

  it("parses HTTP-date to delta ms from now", () => {
    // System time is 2026-04-20T00:00:00Z — target 60s in the future.
    const delta = parseRetryAfterMs("Mon, 20 Apr 2026 00:01:00 GMT");
    expect(delta).toBe(60_000);
  });

  it("returns 0 for null / empty / unparseable", () => {
    expect(parseRetryAfterMs(null)).toBe(0);
    expect(parseRetryAfterMs("")).toBe(0);
    expect(parseRetryAfterMs("not-a-date")).toBe(0);
  });
});

describe("isRateLimited", () => {
  it("returns true for GitHubRateLimitedError", () => {
    expect(isRateLimited(new GitHubRateLimitedError(Date.now()))).toBe(true);
  });

  it("returns false for other errors", () => {
    expect(isRateLimited(new Error("nope"))).toBe(false);
    expect(isRateLimited(null)).toBe(false);
    expect(isRateLimited(undefined)).toBe(false);
    expect(isRateLimited("string")).toBe(false);
  });
});
