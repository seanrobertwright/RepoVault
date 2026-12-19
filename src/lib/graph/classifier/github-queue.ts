/**
 * The classifier's queue for GitHub requests and AI batches, until the classifier moves
 * to Rust in #73. The sync that shared it is in Rust now.
 *
 * At most four tasks run at once. A GitHub rate limit pauses the queue until it ends,
 * and the request is sent once more.
 */
import PQueue from "p-queue";
import {
  cachedGitHubFetch,
  GitHubCacheError,
  type CachedFetchResult,
} from "@/lib/github-cache";

export const queue = new PQueue({ concurrency: 4 });

let pauseResumeAtMs = 0;
let pauseTimer: ReturnType<typeof setTimeout> | null = null;

function isRetryableRateLimit(err: unknown): err is GitHubCacheError {
  return err instanceof GitHubCacheError && err.status === 429;
}

async function add<T>(task: () => Promise<T>): Promise<T> {
  const result = await queue.add(task);
  if (!result) throw new Error("Queue returned undefined — task was cancelled");
  return result;
}

/** Sends a GitHub request through the queue, once more after a rate limit ends. */
export async function queueFetch(
  url: string,
  token: string,
  userId: string
): Promise<CachedFetchResult> {
  const task = () => cachedGitHubFetch(url, token, userId);
  try {
    return await add(task);
  } catch (err) {
    if (!isRetryableRateLimit(err)) throw err;
    pauseUntil((err.rateLimitReset ?? Math.ceil(Date.now() / 1000)) * 1000);
    return add(task);
  }
}

/**
 * Pause the queue until `resetAtMs` (epoch ms). In-flight tasks keep running.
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
