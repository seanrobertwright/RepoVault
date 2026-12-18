"use client";

import { useState, useEffect, useCallback } from "react";
import { BarChart3, Loader2, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import type { Stats } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";
import { languageColors } from "@/lib/language-colors";

/* ---------- Types ---------- */

interface ContributorWeek {
  w: number;
  a: number;
  d: number;
  c: number;
}

interface ContributorStat {
  author: { login: string; avatar_url: string; html_url: string };
  total: number;
  weeks: ContributorWeek[];
}

interface WeeklyActivity {
  week: number;
  total: number;
  days: number[];
}

// codeFrequency: [timestamp, additions, deletions][]
type CodeFrequencyWeek = [number, number, number];

interface StatsData {
  status: "ready" | "computing";
  retryAfter?: number;
  contributors: ContributorStat[];
  commitActivity: WeeklyActivity[];
  codeFrequency: CodeFrequencyWeek[];
  languages: Record<string, number>;
}

interface InsightsTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

/* ---------- Helpers ---------- */

function monthLabel(timestamp: number): string {
  const d = new Date(timestamp * 1000);
  return d.toLocaleDateString("en-US", { month: "short" });
}

/* ---------- SVG Chart Components ---------- */

function Sparkline({ weeks }: { weeks: ContributorWeek[] }) {
  const recent = weeks.slice(-12);
  const max = Math.max(...recent.map((w) => w.c), 1);
  const barW = 3;
  const gap = 1;
  const h = 16;
  const w = recent.length * (barW + gap);

  return (
    <svg width={w} height={h} className="inline-block align-middle">
      {recent.map((week, i) => {
        const barH = Math.max((week.c / max) * h, 1);
        return (
          <rect
            key={i}
            x={i * (barW + gap)}
            y={h - barH}
            width={barW}
            height={barH}
            className="fill-primary"
            rx={0.5}
          />
        );
      })}
    </svg>
  );
}

function CommitActivityChart({ data }: { data: WeeklyActivity[] }) {
  if (!data.length) return null;

  const width = 600;
  const height = 120;
  const padding = { top: 10, right: 10, bottom: 24, left: 36 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const max = Math.max(...data.map((w) => w.total), 1);
  const barW = Math.max(chartW / data.length - 1, 1);

  // Month labels: show label when month changes
  const monthLabels: { x: number; label: string }[] = [];
  let lastMonth = "";
  data.forEach((w, i) => {
    const m = monthLabel(w.week);
    if (m !== lastMonth) {
      monthLabels.push({
        x: padding.left + i * (chartW / data.length) + barW / 2,
        label: m,
      });
      lastMonth = m;
    }
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="xMidYMid meet">
      {/* Y-axis labels */}
      <text x={padding.left - 4} y={padding.top + 8} textAnchor="end" className="fill-muted-foreground text-[8px]">
        {max}
      </text>
      <text x={padding.left - 4} y={height - padding.bottom} textAnchor="end" className="fill-muted-foreground text-[8px]">
        0
      </text>

      {/* Bars */}
      {data.map((w, i) => {
        const barH = Math.max((w.total / max) * chartH, 0.5);
        return (
          <rect
            key={i}
            x={padding.left + i * (chartW / data.length)}
            y={padding.top + chartH - barH}
            width={barW}
            height={barH}
            className="fill-primary"
            rx={0.5}
            opacity={0.8}
          />
        );
      })}

      {/* Month labels */}
      {monthLabels.map((ml, i) => (
        <text key={i} x={ml.x} y={height - 4} textAnchor="middle" className="fill-muted-foreground text-[7px]">
          {ml.label}
        </text>
      ))}
    </svg>
  );
}

function CodeFrequencyChart({ data }: { data: CodeFrequencyWeek[] }) {
  if (!data.length) return null;

  const width = 600;
  const height = 100;
  const padding = { top: 10, right: 10, bottom: 24, left: 36 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const maxAdd = Math.max(...data.map((w) => w[1]), 1);
  const maxDel = Math.max(...data.map((w) => Math.abs(w[2])), 1);
  const maxVal = Math.max(maxAdd, maxDel);

  const midY = padding.top + chartH / 2;
  const halfH = chartH / 2;

  // Build area paths
  const stepX = chartW / (data.length - 1 || 1);

  const addPoints = data.map((w, i) => {
    const x = padding.left + i * stepX;
    const y = midY - (w[1] / maxVal) * halfH;
    return `${x},${y}`;
  });
  const addPath = `M${padding.left},${midY} L${addPoints.join(" L")} L${padding.left + (data.length - 1) * stepX},${midY} Z`;

  const delPoints = data.map((w, i) => {
    const x = padding.left + i * stepX;
    const y = midY + (Math.abs(w[2]) / maxVal) * halfH;
    return `${x},${y}`;
  });
  const delPath = `M${padding.left},${midY} L${delPoints.join(" L")} L${padding.left + (data.length - 1) * stepX},${midY} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="xMidYMid meet">
      {/* Zero line */}
      <line x1={padding.left} y1={midY} x2={width - padding.right} y2={midY} className="stroke-muted-foreground/30" strokeWidth={0.5} />

      {/* Additions area (green, above) */}
      <path d={addPath} fill="oklch(0.7 0.18 145)" opacity={0.5} />

      {/* Deletions area (red, below) */}
      <path d={delPath} fill="oklch(0.65 0.2 25)" opacity={0.5} />

      {/* Labels */}
      <text x={padding.left - 4} y={padding.top + 8} textAnchor="end" className="fill-muted-foreground text-[7px]">
        +{maxVal}
      </text>
      <text x={padding.left - 4} y={height - padding.bottom} textAnchor="end" className="fill-muted-foreground text-[7px]">
        -{maxVal}
      </text>
    </svg>
  );
}

function LanguagesBar({ languages }: { languages: Record<string, number> }) {
  const total = Object.values(languages).reduce((a, b) => a + b, 0);
  if (!total) return null;

  const sorted = Object.entries(languages).sort(([, a], [, b]) => b - a);

  return (
    <div>
      {/* Stacked bar */}
      <div className="flex h-3 rounded-full overflow-hidden">
        {sorted.map(([lang, bytes]) => {
          const pct = (bytes / total) * 100;
          return (
            <div
              key={lang}
              style={{
                width: `${pct}%`,
                backgroundColor: languageColors[lang] ?? "#8b8b8b",
              }}
              title={`${lang}: ${pct.toFixed(1)}%`}
            />
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
        {sorted.map(([lang, bytes]) => {
          const pct = (bytes / total) * 100;
          return (
            <div key={lang} className="flex items-center gap-1.5 text-xs">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: languageColors[lang] ?? "#8b8b8b" }}
              />
              <span className="text-foreground">{lang}</span>
              {pct > 5 && <span className="text-muted-foreground">{pct.toFixed(1)}%</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Main Component ---------- */

export function InsightsTab({ owner, name, onRateLimitUpdate }: InsightsTabProps) {
  const [data, setData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAllContributors, setShowAllContributors] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/github/stats?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
        { credentials: "include" }
      );

      const remaining = res.headers.get("x-ratelimit-remaining");
      const reset = res.headers.get("x-ratelimit-reset");
      if (remaining && reset) {
        onRateLimitUpdate?.(parseInt(remaining), parseInt(reset));
      }

      if (!res.ok) {
        throw new Error(`Failed to fetch stats (${res.status})`);
      }

      const json: Stats = await res.json();

      if (json.status === "computing") {
        setComputing(true);
        return false; // signal to retry
      }

      setComputing(false);
      setData({
        status: json.status,
        contributors: fromGitHub<ContributorStat[]>(json.contributors),
        commitActivity: fromGitHub<WeeklyActivity[]>(json.commitActivity),
        codeFrequency: fromGitHub<CodeFrequencyWeek[]>(json.codeFrequency),
        languages: fromGitHub<Record<string, number>>(json.languages),
      });
      return true; // done
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load insights");
      return true; // stop retrying on error
    }
  }, [owner, name, onRateLimitUpdate]);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    async function poll() {
      setLoading(true);
      setError(null);

      const done = await fetchStats();

      if (!cancelled && !done) {
        // Stats computing, retry after 3s
        timeoutId = setTimeout(async () => {
          if (!cancelled) {
            const done2 = await fetchStats();
            if (!cancelled && !done2) {
              timeoutId = setTimeout(poll, 3000);
            } else {
              setLoading(false);
            }
          }
        }, 3000);
      } else {
        setLoading(false);
      }
    }

    poll();

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [fetchStats]);

  if (loading && !computing) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mb-2" />
        <p className="text-sm">Loading insights...</p>
      </div>
    );
  }

  if (computing) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mb-2" />
        <p className="text-sm font-medium">Computing stats...</p>
        <p className="text-xs mt-1">GitHub is generating statistics for this repository. This may take a moment.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <AlertCircle className="w-8 h-8 mb-2 text-destructive" />
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const contributors = data.contributors
    ? [...data.contributors].sort((a, b) => b.total - a.total)
    : [];
  const displayContributors = showAllContributors
    ? contributors
    : contributors.slice(0, 10);

  return (
    <div className="p-4 space-y-6">
      {/* Contributors */}
      {contributors.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3">Contributors</h3>
          <div className="space-y-2">
            {displayContributors.map((c, i) => {
              const totalAdd = c.weeks.reduce((s, w) => s + w.a, 0);
              const totalDel = c.weeks.reduce((s, w) => s + w.d, 0);
              return (
                <div
                  key={c.author?.login ?? i}
                  className="flex items-center gap-3 text-sm py-1.5 px-2 rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <span className="text-muted-foreground w-5 text-right text-xs">{i + 1}</span>
                  {c.author?.avatar_url && (
                    <img
                      src={c.author.avatar_url}
                      alt={c.author.login}
                      className="w-6 h-6 rounded-full"
                    />
                  )}
                  <a
                    href={c.author?.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium hover:underline truncate min-w-0"
                  >
                    {c.author?.login ?? "Unknown"}
                  </a>
                  <span className="text-muted-foreground ml-auto text-xs whitespace-nowrap">
                    {c.total} commits
                  </span>
                  <span className="text-xs whitespace-nowrap" style={{ color: "oklch(0.7 0.18 145)" }}>
                    +{totalAdd.toLocaleString()}
                  </span>
                  <span className="text-xs whitespace-nowrap" style={{ color: "oklch(0.65 0.2 25)" }}>
                    -{totalDel.toLocaleString()}
                  </span>
                  <Sparkline weeks={c.weeks} />
                </div>
              );
            })}
          </div>
          {contributors.length > 10 && (
            <button
              onClick={() => setShowAllContributors(!showAllContributors)}
              className="flex items-center gap-1 text-xs text-primary hover:underline mt-2 ml-7"
            >
              {showAllContributors ? (
                <>
                  <ChevronUp className="w-3 h-3" /> Show top 10
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" /> Show all {contributors.length}
                </>
              )}
            </button>
          )}
        </section>
      )}

      {/* Commit Activity */}
      {data.commitActivity && data.commitActivity.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3">Commit Activity</h3>
          <div className="bg-muted/30 rounded-lg p-3">
            <CommitActivityChart data={data.commitActivity} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">Weekly commits over the past year</p>
        </section>
      )}

      {/* Code Frequency */}
      {data.codeFrequency && data.codeFrequency.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3">Code Frequency</h3>
          <div className="bg-muted/30 rounded-lg p-3">
            <CodeFrequencyChart data={data.codeFrequency} />
          </div>
          <div className="flex gap-4 text-xs text-muted-foreground mt-1">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "oklch(0.7 0.18 145)" }} />
              Additions
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "oklch(0.65 0.2 25)" }} />
              Deletions
            </span>
          </div>
        </section>
      )}

      {/* Languages */}
      {data.languages && Object.keys(data.languages).length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3">Languages</h3>
          <LanguagesBar languages={data.languages} />
        </section>
      )}

      {/* Empty state if no data at all */}
      {!contributors.length &&
        (!data.commitActivity || !data.commitActivity.length) &&
        (!data.languages || !Object.keys(data.languages).length) && (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BarChart3 className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm">No insights available for this repository</p>
          </div>
        )}
    </div>
  );
}
