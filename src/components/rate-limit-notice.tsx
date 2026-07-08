"use client";

import { useEffect, useState } from "react";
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
 * Format a remaining-ms duration per UI-SPEC:
 *   >= 1h  → "{H}h {mm}m"   (e.g. "1h 03m")
 *   < 1min → "{ss}s"        (e.g. "42s")
 *   else   → "{mm}:{ss}"    (e.g. "04:07")
 * Zero-padded, tabular-mono at the call site to avoid width jitter.
 */
function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (totalSec >= 3600) return `${hours}h ${pad(minutes)}m`;
  if (totalSec < 60) return `${pad(seconds)}s`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function RateLimitNotice({
  resetAt,
  onRetry,
  variant = "search",
}: RateLimitNoticeProps) {
  const resetMs = resetAt != null ? resetAt * 1000 : 0;

  // SSR-safe: never read Date.now() during the first paint. `mounted` gates the
  // live value so the server render and the initial client render agree.
  const [mounted, setMounted] = useState(false);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    setMounted(true);

    // Drift-free: recompute against Date.now() each tick rather than
    // decrementing a stored counter (survives tab-throttling).
    const compute = () => Math.max(0, resetMs - Date.now());

    const initial = compute();
    setRemaining(initial);
    // Elapsed on mount → skip the interval entirely.
    if (initial === 0) return;

    const id = setInterval(() => {
      const next = compute();
      setRemaining(next);
      // Clear at 0 — never leave a live interval running.
      if (next === 0) clearInterval(id);
    }, 1000);

    // Clear on unmount.
    return () => clearInterval(id);
  }, [resetMs]);

  const elapsed = mounted && remaining === 0;
  const countdown = mounted ? formatCountdown(remaining) : "shortly";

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
