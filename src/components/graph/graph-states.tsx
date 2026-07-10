"use client";

import { AlertTriangle, WifiOff } from "lucide-react";

/**
 * GitGowen graph state surfaces (GRAPH-02, GRAPH-12).
 *
 * Each is a centered presentational block within the graph card using semantic
 * Tailwind tokens (no legacy neon classes). Copy matches the 24-UI-SPEC
 * Copywriting Contract character-for-character. All interpolated values render
 * as plain React-auto-escaped text — never `dangerouslySetInnerHTML`, never the
 * raw `lastError` (T-24-05-03).
 */

function StateBlock({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[600px] flex-col items-center justify-center gap-2 px-6 text-center">
      {children}
    </div>
  );
}

/** Missing-data first-visit progress (GRAPH-02); `count` comes from the poll's `progress`. */
export function GraphProgressSkeleton({ count }: { count: number }) {
  return (
    <StateBlock>
      <h2 className="text-base font-semibold text-foreground">
        {"Building graph…"}
      </h2>
      <p className="text-sm text-muted-foreground">{`${count} commits loaded`}</p>
      <div className="mt-2 h-1 w-40 overflow-hidden rounded-full bg-muted">
        <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
      </div>
    </StateBlock>
  );
}

export function GraphEmptyState() {
  return (
    <StateBlock>
      <h2 className="text-base font-semibold text-foreground">
        {"No commits yet"}
      </h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {"This repository has no commit history to graph. Push commits, then press Refresh to build the graph."}
      </p>
    </StateBlock>
  );
}

/** GRAPH-12 rate-limit. `retryAt` is the parsed local time from classifySyncError. */
export function GraphRateLimitState({ retryAt }: { retryAt: string | null }) {
  return (
    <StateBlock>
      <AlertTriangle className="size-6 text-destructive" aria-hidden="true" />
      <p className="max-w-md text-sm text-muted-foreground">
        {`GitHub rate limit reached. The graph will refresh automatically at ${retryAt} local time.`}
      </p>
    </StateBlock>
  );
}

export function GraphNetworkErrorState() {
  return (
    <StateBlock>
      <WifiOff className="size-6 text-destructive" aria-hidden="true" />
      <p className="max-w-md text-sm text-muted-foreground">
        {"Couldn't reach GitHub. Check your connection and press Refresh to try again."}
      </p>
    </StateBlock>
  );
}
