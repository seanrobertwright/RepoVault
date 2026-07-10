"use client";

import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { cn } from "@/lib/utils";

export interface GraphToolbarProps {
  /** D-07 force-refresh — parent wires this to `useGraphSync.refresh`. */
  onRefresh: () => void;
  /** Drives the spinning icon + disabled/aria-busy state. */
  isSyncing: boolean;
  /** D-08 controlled ephemeral toggle (parent resets to false every visit). */
  showRewritten: boolean;
  onToggleRewritten: () => void;
}

/**
 * Presentational graph toolbar (D-04/D-07/D-08). Owns NO sync state — Refresh,
 * the ephemeral "Show rewritten history" toggle, and the muted "Syncing…" pill
 * are all driven by the parent's `useGraphSync` controller.
 *
 * Refresh is `disabled`/`aria-busy` while syncing so a user cannot fire
 * back-to-back sync POSTs from the button (defense-in-depth over the server 409,
 * T-24-05-01). The toggle is controlled via `aria-pressed`; its pressed state
 * uses the `--accent` token. The Syncing pill is muted, never accent.
 */
export function GraphToolbar({
  onRefresh,
  isSyncing,
  showRewritten,
  onToggleRewritten,
}: GraphToolbarProps) {
  return (
    <div className="flex h-10 items-center justify-between gap-2 border-b border-border px-2">
      {/* Plan 24-09: the reused compact ThemeSwitcher (six theme dots). It
          self-manages the theme via the app-wide ThemeProvider context and
          needs no props, so GraphToolbar's contract is unchanged. Clicking a dot
          re-tints the live Pixi canvas via CommitGraphPanel's useTheme effect
          (GRAPH-11). */}
      <ThemeSwitcher />

      <div className="flex items-center gap-2">
        {isSyncing && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"
          >
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            Syncing…
          </span>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={showRewritten}
          onClick={onToggleRewritten}
          className={cn(
            "min-h-8",
            showRewritten && "bg-accent text-accent-foreground"
          )}
        >
          Show rewritten history
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={isSyncing}
          aria-busy={isSyncing}
          className="min-h-8"
        >
          <RefreshCw
            className={cn("size-3.5", isSyncing && "animate-spin")}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>
    </div>
  );
}
