/**
 * Shared p-queue singleton for all GitHub API calls (SYNC-11).
 *
 * A single queue at concurrency=4 caps REST + GraphQL together, so bursts
 * of commit fetches and PR enrichments cannot collectively exceed GitHub's
 * abuse-detection thresholds.
 *
 * `pauseUntil(resetAtMs)` is used by ratelimit.ts to drain the queue when
 * the remaining budget hits 0 and auto-resume at the reset timestamp.
 */
import PQueue from "p-queue";
import {
  cachedGitHubFetch,
  GitHubCacheError,
  type CachedFetchResult,
} from "@/lib/github-cache";
import {
  cachedGitHubGraphQL,
  type CachedGraphQLResult,
} from "@/lib/graph/github-graphql-cache";
import { prisma } from "@/lib/prisma";
import { GitHubRateLimitedError } from "@/lib/graph/types";

// SYNC-11: cap concurrent GitHub calls at 4 across REST + GraphQL combined.
export const queue = new PQueue({ concurrency: 4 });

let pauseResumeAtMs = 0;
let pauseTimer: ReturnType<typeof setTimeout> | null = null;

function formatResumeTime(resetAtMs: number): string {
  return new Date(resetAtMs).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function markRateLimitPause(resetAtMs: number): Promise<void> {
  await prisma.syncJob
    .updateMany({
      where: { status: "running" },
      data: { lastError: `Rate limited, resuming at ${formatResumeTime(resetAtMs)}` },
    })
    .catch(() => {});
}

async function clearRateLimitPause(): Promise<void> {
  await prisma.syncJob
    .updateMany({
      where: { status: "running", lastError: { startsWith: "Rate limited" } },
      data: { lastError: null },
    })
    .catch(() => {});
}

function isRetryableRateLimit(err: unknown): err is GitHubCacheError {
  return err instanceof GitHubCacheError && err.status === 429;
}

async function runWithRateLimitRetry<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await queue.add(task).then((result) => {
      if (!result) throw new Error("Queue returned undefined — task was cancelled");
      return result;
    });
  } catch (err) {
    if (!isRetryableRateLimit(err)) throw err;
    const resetAtMs = (err.rateLimitReset ?? Math.ceil(Date.now() / 1000)) * 1000;
    pauseUntil(resetAtMs);
    await markRateLimitPause(resetAtMs);

    try {
      return await queue.add(task).then((result) => {
        if (!result) throw new Error("Queue returned undefined — task was cancelled");
        return result;
      });
    } catch (retryErr) {
      if (isRetryableRateLimit(retryErr)) {
        const retryResetAtMs =
          (retryErr.rateLimitReset ?? Math.ceil(resetAtMs / 1000)) * 1000;
        pauseUntil(retryResetAtMs);
        await markRateLimitPause(retryResetAtMs);
        throw new GitHubRateLimitedError(retryResetAtMs);
      }
      throw retryErr;
    }
  }
}

export async function queueFetch(
  url: string,
  token: string,
  userId: string
): Promise<CachedFetchResult> {
  return runWithRateLimitRetry(() => cachedGitHubFetch(url, token, userId));
}

export async function queueGraphQL<T = unknown>(
  query: string,
  variables: Record<string, unknown>,
  token: string,
  userId: string
): Promise<CachedGraphQLResult<T>> {
  return runWithRateLimitRetry(() =>
    cachedGitHubGraphQL<T>(query, variables, token, userId)
  );
}

/**
 * Pause the queue until `resetAtMs` (epoch ms). In-flight tasks keep running
 * so we drain the bucket cleanly rather than cancelling nearly-done work.
 * Later reset times extend the pause; equal/earlier resets are ignored.
 */
export function pauseUntil(resetAtMs: number): void {
  if (queue.isPaused && resetAtMs <= pauseResumeAtMs) return;

  pauseResumeAtMs = resetAtMs;
  if (pauseTimer) clearTimeout(pauseTimer);

  const delay = Math.max(0, resetAtMs - Date.now());
  if (!queue.isPaused) queue.pause();
  pauseTimer = setTimeout(() => {
    pauseTimer = null;
    pauseResumeAtMs = 0;
    queue.start();
    void clearRateLimitPause();
  }, delay);
}

// Test-only reset helper — clears pending tasks and resumes.
export function __resetQueueForTests(): void {
  queue.clear();
  if (pauseTimer) clearTimeout(pauseTimer);
  pauseTimer = null;
  pauseResumeAtMs = 0;
  if (queue.isPaused) queue.start();
}