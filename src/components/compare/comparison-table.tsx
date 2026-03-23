"use client";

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

interface ComparisonTableProps {
  repos: CompareRepoData[];
  repoColors: string[];
  dataAsOf: string | null;
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "N/A";
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return "N/A";
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "1 day ago";
  if (diffDays < 30) return `${diffDays} days ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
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
      getValue: (r) => timeAgo(r.lastActivityAt),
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
    <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-destructive/20">
        <h2
          className="text-lg font-bold text-foreground flex items-center gap-2"
          style={{ textShadow: "var(--glow-muted)" }}
        >
          Side-by-Side Comparison
        </h2>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          {/* Header: repo names */}
          <thead>
            <tr className="border-b border-destructive/10">
              <th className="text-left px-5 py-3 text-sm text-muted-foreground font-medium w-36">
                Metric
              </th>
              {repos.map((repo, idx) => (
                <th key={repo.id} className="px-5 py-3 text-left min-w-[150px]">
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
            {metrics.map((metric) => {
              const winnerIdx = getWinnerIndex(metric);
              const Icon = metric.icon;
              return (
                <tr
                  key={metric.label}
                  className="border-b border-destructive/5 hover:bg-foreground//3 transition-colors"
                >
                  <td className="px-5 py-3">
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
                      <td key={repo.id} className="px-5 py-3">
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
    </div>
    </>
  );
}
