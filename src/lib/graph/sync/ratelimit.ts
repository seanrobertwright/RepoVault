/**
 * Rate-limit detection + queue pause/resume helpers (SYNC-10).
 *
 * Plan 04's orchestrator calls `handleRateLimit` after every REST fetch
 * and `handleGraphQLRateLimit` after every GraphQL call. When the remaining
 * budget hits 0 the shared queue is paused until the reset timestamp via
 * `pauseUntil` from queue.ts.
 */
import { pauseUntil } from "./queue";
import { GitHubRateLimitedError } from "@/lib/graph/types";

/**
 * Inspect REST rate-limit fields from a `cachedGitHubFetch` result.
 * Returns true if the queue was paused. `rateLimitReset` is epoch SECONDS
 * per GitHub's `x-ratelimit-reset` header (see src/lib/github-cache.ts).
 */
export function handleRateLimit(args: {
  rateLimitRemaining: number;
  rateLimitReset: number; // epoch SECONDS
}): boolean {
  if (args.rateLimitRemaining > 0) return false;
  const resetMs = args.rateLimitReset * 1000;
  pauseUntil(resetMs);
  return true;
}

/**
 * Same as `handleRateLimit` for GraphQL — `cachedGitHubGraphQL` already
 * converts `rateLimit.resetAt` (ISO string) to epoch ms in
 * `rateLimitResetAt`, so no unit conversion is needed here.
 */
export function handleGraphQLRateLimit(args: {
  rateLimitRemaining: number;
  rateLimitResetAt: number; // epoch MS
}): boolean {
  if (args.rateLimitRemaining > 0) return false;
  pauseUntil(args.rateLimitResetAt);
  return true;
}

/**
 * Parse a `Retry-After` header value. Accepts either a delta-seconds integer
 * or an HTTP-date, returning the delay in milliseconds from now. Returns 0
 * when the header is missing or unparseable.
 */
export function parseRetryAfterMs(retryAfterHeader: string | null): number {
  if (!retryAfterHeader) return 0;
  const trimmed = retryAfterHeader.trim();
  // Integer delta-seconds must be fully numeric — Date.parse accepts some
  // numeric-looking strings as years, so we reject anything with a non-digit.
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10) * 1000;
  }
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate)) return Math.max(0, asDate - Date.now());
  return 0;
}

export function isRateLimited(err: unknown): err is GitHubRateLimitedError {
  return err instanceof GitHubRateLimitedError;
}

export { GitHubRateLimitedError };
