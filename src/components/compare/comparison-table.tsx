"use client";

import * as React from "react";
import {
  Star,
  GitFork,
  AlertCircle,
  Code2,
  Clock,
  Calendar,
  Package,
  Archive,
  ExternalLink,
  Trophy,
} from "lucide-react";
import type { CompareRepoData } from "@/app/(dashboard)/compare/page";
import { languageColors } from "@/lib/language-colors";
import { timeAgo, formatCount } from "@/lib/format";

interface ComparisonTableProps {
  repos: CompareRepoData[];
  repoColors: string[];
  dataAsOf: string | null;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "N/A";
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatFreshness(isoDate: string): string {
  const date = new Date(isoDate);
  const relative = timeAgo(isoDate);
  const absolute = date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${relative} (${absolute})`;
}

function repoAge(dateStr: string | null): string {
  if (!dateStr) return "N/A";
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const years = Math.floor(diffDays / 365);
  const months = Math.floor((diffDays % 365) / 30);
  if (years > 0) return `${years}y ${months}mo`;
  return `${months}mo`;
}

type MetricRow = {
  label: string;
  icon: React.ElementType;
  iconColor: string;
  getValue: (r: CompareRepoData) => string | React.ReactNode;
  getNumeric?: (r: CompareRepoData) => number;
  higherIsBetter?: boolean;
};

export function ComparisonTable({ repos, repoColors, dataAsOf }: ComparisonTableProps) {
  const metrics: MetricRow[] = [
    {
      label: "Stars",
      icon: Star,
      iconColor: "var(--destructive)",
      getValue: (r) => formatCount(r.stargazersCount),
      getNumeric: (r) => r.stargazersCount,
      higherIsBetter: true,
    },
    {
      label: "Forks",
      icon: GitFork,
      iconColor: "var(--ring)",
      getValue: (r) => formatCount(r.forksCount),
      getNumeric: (r) => r.forksCount,
      higherIsBetter: true,
    },
    {
      label: "Open Issues",
      icon: AlertCircle,
      iconColor: "var(--chart-1)",
      getValue: (r) => formatCount(r.openIssuesCount),
      getNumeric: (r) => r.openIssuesCount,
      higherIsBetter: false,
    },
    {
      label: "Language",
      icon: Code2,
      iconColor: "var(--chart-4)",
      getValue: (r) => {
        if (!r.language) return "N/A";
        const color = languageColors[r.language] || "var(--muted-foreground)";
        return (
          <span className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: color }}
            />
            {r.language}
          </span>
        );
      },
    },
    {
      label: "Last Activity",
      icon: Clock,
      iconColor: "var(--primary)",
      getValue: (r) => r.lastActivityAt ? timeAgo(r.lastActivityAt) : "N/A",
      getNumeric: (r) =>
        r.lastActivityAt ? new Date(r.lastActivityAt).getTime() : 0,
      higherIsBetter: true,
    },
    {
      label: "Age",
      icon: Calendar,
      iconColor: "var(--chart-3)",
      getValue: (r) => repoAge(r.createdAt),
      getNumeric: (r) => new Date(r.createdAt).getTime(),
      higherIsBetter: false, // older = higher timestamp value, but we want oldest
    },
    {
      label: "Latest Release",
      icon: Package,
      iconColor: "var(--chart-4)",
      getValue: (r) => r.latestRelease || "N/A",
    },
    {
      label: "Archived",
      icon: Archive,
      iconColor: "var(--muted-foreground)",
      getValue: (r) => (r.isArchived ? "Yes" : "No"),
    },
  ];

  // Staggered row reveal
  const [revealedRow, setRevealedRow] = React.useState(-1);
  React.useEffect(() => {
    let row = 0;
    const interval = setInterval(() => {
      setRevealedRow(row);
      row++;
      if (row >= metrics.length) clearInterval(interval);
    }, 60);
    return () => clearInterval(interval);
  }, [metrics.length]);

  function getWinnerIndex(metric: MetricRow): number | null {
    if (!metric.getNumeric) return null;
    const values = repos.map((r) => metric.getNumeric!(r));
    if (values.every((v) => v === values[0])) return null;
    const best = metric.higherIsBetter
      ? Math.max(...values)
      : Math.min(...values);
    return values.indexOf(best);
  }

  return (
    <>
    {dataAsOf && (
      <div className="flex justify-end mb-2">
        <span className="text-xs text-muted-foreground">
          Data as of: {formatFreshness(dataAsOf)}
        </span>
      </div>
    )}
    <div className="relative overflow-hidden rounded border border-primary/30 bg-card/80 backdrop-blur-sm">
      {/* Scanline overlay */}
      <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_2px,rgba(0,0,0,0.03)_2px,rgba(0,0,0,0.03)_4px)]" />
      <div className="border-b border-primary/20 px-4 py-2">
        <span className="font-mono text-[10px] uppercase tracking-widest text-foreground/50">
          Side-by-Side Comparison
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          {/* Header: repo names */}
          <thead>
            <tr className="border-b border-primary/20">
              <th className="border-b border-primary/20 px-4 py-3 text-left font-mono text-[10px] uppercase tracking-widest text-foreground/40 w-36">
                Metric
              </th>
              {repos.map((repo, idx) => (
                <th key={repo.id} className="border-b border-l border-primary/20 px-4 py-3 text-left min-w-[150px]">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: repoColors[idx],
                        boxShadow: `0 0 6px ${repoColors[idx]}80`,
                      }}
                    />
                    <a
                      href={repo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold hover:underline flex items-center gap-1"
                      style={{ color: repoColors[idx] }}
                    >
                      {repo.name}
                      <ExternalLink className="w-3 h-3 opacity-50" />
                    </a>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 pl-[18px]">
                    {repo.owner}
                  </p>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {metrics.map((metric, ri) => {
              const winnerIdx = getWinnerIndex(metric);
              const Icon = metric.icon;
              return (
                <tr
                  key={metric.label}
                  className={`transition-all duration-300 ${
                    ri <= revealedRow ? "opacity-100" : "translate-y-1 opacity-0"
                  } ${
                    ri % 2 === 0 ? "bg-transparent" : "bg-foreground/[0.02]"
                  } border-b border-primary/10 hover:bg-foreground/[0.04]`}
                >
                  <td className="border-b border-primary/10 px-4 py-2.5">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Icon
                        className="w-4 h-4 shrink-0"
                        style={{ color: metric.iconColor }}
                      />
                      {metric.label}
                    </div>
                  </td>
                  {repos.map((repo, idx) => {
                    const isWinner = winnerIdx === idx;
                    return (
                      <td key={repo.id} className="border-b border-l border-primary/10 px-4 py-2.5">
                        <div
                          className={`flex items-center gap-2 text-sm font-medium ${
                            isWinner ? "" : "text-foreground"
                          }`}
                          style={
                            isWinner
                              ? {
                                  color: repoColors[idx],
                                  textShadow: `0 0 8px ${repoColors[idx]}60`,
                                }
                              : undefined
                          }
                        >
                          {metric.getValue(repo)}
                          {isWinner && (
                            <Trophy
                              className="w-3.5 h-3.5 shrink-0"
                              style={{
                                color: repoColors[idx],
                                filter: `drop-shadow(0 0 4px ${repoColors[idx]}80)`,
                              }}
                            />
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* Corner decorations */}
      <div className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-primary/50" />
      <div className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-primary/50" />
      <div className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-primary/50" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-primary/50" />
    </div>
    </>
  );
}
