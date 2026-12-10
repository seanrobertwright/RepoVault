"use client";

import { Sparkles, Skull } from "lucide-react";
import { Link } from "@/shell/link";

interface StatsBarProps {
  totalRepos: number;
  ownedCount: number;
  starredCount: number;
  forkedCount: number;
  languageCount: number;
  trendingRepoCount: number;
  forksBehindCount: number;
  totalForksChecked: number;
}

/**
 * Display-only dashboard summary strip (D-03 / D-05).
 *
 * Replaces the former seven-box stat wall with one quiet horizontal strip so
 * the repo grid leads above the fold. Counts use neutral typography tokens
 * (`--foreground` / `--muted-foreground`) with thin 1px dividers — no per-count
 * category colors (Starred is no longer red, Forked no longer a saturated
 * accent); red/green stay reserved for warnings/confirmations. The language and
 * owned/starred/forked source filters live in the search row (dashboard-client);
 * this strip renders no toggles and no <select>.
 */
export function StatsBar({
  totalRepos,
  ownedCount,
  starredCount,
  forkedCount,
  languageCount,
  trendingRepoCount,
  forksBehindCount,
  totalForksChecked,
}: StatsBarProps) {
  const items: { value: number; noun: string }[] = [
    { value: totalRepos, noun: "repos" },
    { value: starredCount, noun: "starred" },
    { value: forkedCount, noun: "forked" },
    { value: ownedCount, noun: "owned" },
    { value: languageCount, noun: "languages" },
  ];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex flex-wrap items-center">
          {items.map((item, i) => (
            <div key={item.noun} className="flex items-center">
              {i > 0 && (
                <span aria-hidden className="mx-4 h-3 w-px bg-border" />
              )}
              <span className="flex items-baseline gap-1.5">
                <span className="text-foreground font-medium tabular-nums">
                  {item.value}
                </span>
                <span className="text-muted-foreground">{item.noun}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Demoted AI-matches entry point — the theme accent lives on the ✦ mark only. */}
        <Link
          href="/trending"
          className="ml-auto flex items-baseline gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Sparkles
            aria-hidden
            className="w-3.5 h-3.5 self-center text-primary"
          />
          <span className="text-foreground font-medium tabular-nums">
            {trendingRepoCount}
          </span>
          <span>AI matches</span>
        </Link>
      </div>

      {/* Genuine forks-behind warning — a real warning, distinct from the neutral counts. */}
      {forksBehindCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm">
          <Skull className="w-4 h-4 shrink-0 text-destructive" />
          <span className="font-medium text-destructive">
            {forksBehindCount} of {totalForksChecked} forks behind upstream
          </span>
        </div>
      )}
    </div>
  );
}
