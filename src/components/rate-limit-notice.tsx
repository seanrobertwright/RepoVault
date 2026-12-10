"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Clock } from "lucide-react";

/**
 * FOUND-05 — the ONE user-visible surface of the correctness phase.
 *
 * Renders in place of the empty-state in the search Repositories tab and the
 * trending panel when the GitHub REST search API returns a rate limit. A
 * rate limit is a *recoverable, self-healing* degraded state — visually
 * distinct (chart-4 warning tone) from a genuine-empty result (muted) and a
 * genuine failure (the error tone).
 *
 * Contract source of truth: 21-UI-SPEC.md §"Rate-Limit Notice" +
 * §"Countdown Timing Behavior". Tokens ONLY — never a hardcoded colour.
 */
interface RateLimitNoticeProps {
  /**
   * Epoch SECONDS, straight from GitHub's `x-ratelimit-reset` header
   * (`GitHubApiError.rateLimitReset`). Converted to ms here (Pitfall 2: a
   * missed *1000 gives a ~0ms or ~50-year countdown). May be undefined if the
   * header was absent — treated as already-elapsed.
   */
  resetAt: number | undefined;
  /** Re-runs the panel's existing fetch. No new endpoint, no auto-refetch. */
  onRetry: () => void;
  /** search tab uses py-12; the trending centered card uses py-16. */
  variant?: "search" | "trending";
}

/**
 * Format a number of seconds per UI-SPEC:
 *   >= 1h  → "{H}h {mm}m"   (e.g. "1h 03m")
 *   < 1min → "{ss}s"        (e.g. "42s")
 *   else   → "{mm}:{ss}"    (e.g. "04:07")
 * Zero-padded, tabular-mono at the call site to avoid width jitter.
 */
function formatCountdown(totalSec: number): string {
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (totalSec >= 3600) return `${hours}h ${pad(minutes)}m`;
  if (totalSec < 60) return `${pad(seconds)}s`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Whole seconds until `resetMs`, rounded up, so 0 means it has passed. Null on the
 * server and while React hydrates its markup, where the clock would not match.
 *
 * Every tick reads the clock again instead of counting down, so a throttled
 * background tab cannot drift.
 */
export function useRemainingSeconds(resetMs: number): number | null {
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (resetMs <= Date.now()) return () => {};
      const id = setInterval(() => {
        onTick();
        if (resetMs <= Date.now()) clearInterval(id);
      }, 1000);
      return () => clearInterval(id);
    },
    [resetMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.max(0, Math.ceil((resetMs - Date.now()) / 1000)),
    () => null,
  );
}

export function RateLimitNotice({
  resetAt,
  onRetry,
  variant = "search",
}: RateLimitNoticeProps) {
  const resetMs = resetAt != null ? resetAt * 1000 : 0;

  const remaining = useRemainingSeconds(resetMs);
  const elapsed = remaining === 0;
  const countdown = remaining === null ? "shortly" : formatCountdown(remaining);

  const padding = variant === "trending" ? "py-16" : "py-12";

  return (
    <div
      className={`bg-card rounded-xl border border-chart-4/30 ${padding} px-4 text-center`}
    >
      <Clock className="w-10 h-10 text-chart-4 mx-auto mb-4" />
      <h3 className="text-foreground font-medium mb-2">
        GitHub rate limit reached
      </h3>

      {elapsed ? (
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          You can try again now.{" "}
          <button
            type="button"
            onClick={onRetry}
            className="text-primary font-medium hover:underline"
          >
            Try again
          </button>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
          Too many requests to GitHub right now. Results will be available again
          in{" "}
          <span className="font-mono font-medium text-foreground tabular-nums">
            {countdown}
          </span>
          .
        </p>
      )}
    </div>
  );
}
