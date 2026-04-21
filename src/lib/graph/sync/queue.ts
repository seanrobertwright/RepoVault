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
import { cachedGitHubFetch, type CachedFetchResult } from "@/lib/github-cache";
import {
  cachedGitHubGraphQL,
  type CachedGraphQLResult,
} from "@/lib/graph/github-graphql-cache";

// SYNC-11: cap concurrent GitHub calls at 4 across REST + GraphQL combined.
export const queue = new PQueue({ concurrency: 4 });

export async function queueFetch(
  url: string,
  token: string,
  userId: string
): Promise<CachedFetchResult> {
  const result = await queue.add(() => cachedGitHubFetch(url, token, userId));
  if (!result) throw new Error("Queue returned undefined — task was cancelled");
  return result;
}

export async function queueGraphQL<T = unknown>(
  query: string,
  variables: Record<string, unknown>,
  token: string,
  userId: string
): Promise<CachedGraphQLResult<T>> {
  const result = await queue.add(() =>
    cachedGitHubGraphQL<T>(query, variables, token, userId)
  );
  if (!result) throw new Error("Queue returned undefined — task was cancelled");
  return result;
}

/**
 * Pause the queue until `resetAtMs` (epoch ms). In-flight tasks keep running
 * so we drain the bucket cleanly rather than cancelling nearly-done work.
 * If already paused, this is a no-op — callers can invoke freely without
 * tracking state.
 */
export function pauseUntil(resetAtMs: number): void {
  const delay = Math.max(0, resetAtMs - Date.now());
  if (queue.isPaused) return;
  queue.pause();
  setTimeout(() => queue.start(), delay);
}

// Test-only reset helper — clears pending tasks and resumes.
export function __resetQueueForTests(): void {
  queue.clear();
  if (queue.isPaused) queue.start();
}
