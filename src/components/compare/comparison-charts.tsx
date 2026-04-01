"use client";

import type { CompareRepoData } from "@/app/(dashboard)/compare/page";
import { formatCount } from "@/lib/format";

interface ComparisonChartsProps {
  repos: CompareRepoData[];
  repoColors: string[];
}

// ----- Bar Chart -----
function BarChart({
  repos,
  repoColors,
  label,
  getValue,
}: {
  repos: CompareRepoData[];
  repoColors: string[];
  label: string;
  getValue: (r: CompareRepoData) => number;
}) {
  const values = repos.map(getValue);
  const maxVal = Math.max(...values, 1);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
        {label}
      </span>
      {repos.map((repo, idx) => {
        const pct = (values[idx] / maxVal) * 100;
        const isWinner = values[idx] === maxVal && values.filter((v) => v === maxVal).length === 1;
        return (
          <div key={repo.id} className="flex items-center gap-3">
            <span
              className="text-xs font-medium w-24 truncate text-right"
              style={{ color: repoColors[idx] }}
            >
              {repo.name}
            </span>
            <div className="flex-1 h-6 bg-background rounded-md overflow-hidden relative">
              <div
                className="h-full rounded-md transition-all duration-700 ease-out relative"
                style={{
                  width: `${Math.max(pct, 2)}%`,
                  backgroundColor: `${repoColors[idx]}30`,
                  borderRight: `2px solid ${repoColors[idx]}`,
                  boxShadow: isWinner
                    ? `0 0 12px ${repoColors[idx]}40, inset 0 0 12px ${repoColors[idx]}20`
                    : `inset 0 0 8px ${repoColors[idx]}15`,
                }}
              >
                {/* Scanline effect */}
                <div
                  className="absolute inset-0 opacity-20"
                  style={{
                    backgroundImage: `repeating-linear-gradient(0deg, transparent, transparent 2px, ${repoColors[idx]}15 2px, ${repoColors[idx]}15 4px)`,
                  }}
                />
              </div>
            </div>
            <span
              className="text-xs font-bold w-16 text-right tabular-nums"
              style={{
                color: isWinner ? repoColors[idx] : "var(--foreground)",
                textShadow: isWinner
                  ? `0 0 6px ${repoColors[idx]}60`
                  : undefined,
              }}
            >
              {formatCount(values[idx])}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ----- Radar Chart (SVG) -----
function RadarChart({
  repos,
  repoColors,
}: {
  repos: CompareRepoData[];
  repoColors: string[];
}) {
  const metrics = [
    { label: "Stars", getValue: (r: CompareRepoData) => r.stargazersCount },
    { label: "Forks", getValue: (r: CompareRepoData) => r.forksCount },
    { label: "Issues", getValue: (r: CompareRepoData) => r.openIssuesCount },
    {
      label: "Activity",
      getValue: (r: CompareRepoData) => {
        if (!r.lastActivityAt) return 0;
        const daysAgo =
          (Date.now() - new Date(r.lastActivityAt).getTime()) /
          (1000 * 60 * 60 * 24);
        return Math.max(0, 365 - daysAgo); // Invert so recent = higher
      },
    },
    {
      label: "Age",
      getValue: (r: CompareRepoData) => {
        const daysOld =
          (Date.now() - new Date(r.createdAt).getTime()) /
          (1000 * 60 * 60 * 24);
        return daysOld;
      },
    },
  ];

  const numAxes = metrics.length;
  const cx = 150;
  const cy = 150;
  const radius = 110;
  const levels = 4;

  // Normalize values: for each metric, find the max across all repos
  const maxValues = metrics.map((m) =>
    Math.max(...repos.map((r) => m.getValue(r)), 1)
  );

  function polarToCartesian(
    angle: number,
    r: number
  ): { x: number; y: number } {
    const a = angle - Math.PI / 2;
    return {
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    };
  }

  const angleStep = (2 * Math.PI) / numAxes;

  // Concentric circle radii
  const gridRadii = Array.from({ length: levels }, (_, l) => (radius * (l + 1)) / levels);

  // Axis lines from center to edge
  const axisLines = Array.from({ length: numAxes }, (_, i) => {
    const p = polarToCartesian(i * angleStep, radius);
    return { x1: cx, y1: cy, x2: p.x, y2: p.y };
  });

  // Axis labels positioned outside the circle
  const labels = metrics.map((m, i) => {
    const p = polarToCartesian(i * angleStep, radius + 20);
    return { x: p.x, y: p.y, text: m.label };
  });

  // Repo data polygons
  const repoPolygons = repos.map((repo, repoIdx) => {
    const dataPoints = metrics.map((m, i) => {
      const raw = m.getValue(repo);
      const normalized = raw / maxValues[i];
      const r = normalized * radius;
      return polarToCartesian(i * angleStep, r);
    });
    const points = dataPoints.map((p) => `${p.x},${p.y}`).join(" ");
    return { points, dataPoints, color: repoColors[repoIdx], name: repo.name };
  });

  // Format large numbers for display
  function formatValue(val: number): string {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
    return Math.round(val).toString();
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
        Radar Comparison
      </span>
      <svg viewBox="0 0 300 300" className="w-full max-w-[320px]">
        {/* Concentric circle gridlines */}
        {gridRadii.map((r, i) => (
          <circle
            key={`grid-${i}`}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth="0.8"
            opacity={0.3}
          />
        ))}

        {/* Axis spoke lines */}
        {axisLines.map((line, i) => (
          <line
            key={i}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke="var(--muted-foreground)"
            strokeWidth="0.8"
            opacity={0.35}
          />
        ))}

        {/* Scale values along first axis (Stars) */}
        {gridRadii.map((r, l) => {
          const p = polarToCartesian(0, r);
          const scaledVal = maxValues[0] * ((l + 1) / levels);
          return (
            <text
              key={`scale-${l}`}
              x={p.x + 4}
              y={p.y - 4}
              fill="var(--muted-foreground)"
              fontSize="7"
              opacity={0.6}
            >
              {formatValue(scaledVal)}
            </text>
          );
        })}

        {/* Repo filled polygons — rendered with fillOpacity for transparency */}
        {repoPolygons.map((poly, i) => (
          <polygon
            key={i}
            points={poly.points}
            fill={poly.color}
            fillOpacity={0.3}
            stroke={poly.color}
            strokeWidth="2"
            strokeOpacity={0.9}
          />
        ))}

        {/* Data point dots */}
        {repoPolygons.map((poly, repoIdx) =>
          poly.dataPoints.map((p, metricIdx) => (
            <circle
              key={`dot-${repoIdx}-${metricIdx}`}
              cx={p.x}
              cy={p.y}
              r="3"
              fill={repoColors[repoIdx]}
            />
          ))
        )}

        {/* Axis labels */}
        {labels.map((label, i) => (
          <text
            key={i}
            x={label.x}
            y={label.y}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--muted-foreground)"
            fontSize="10"
            fontFamily="inherit"
          >
            {label.text}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 justify-center">
        {repos.map((repo, idx) => (
          <div key={repo.id} className="flex items-center gap-1.5">
            <div
              className="w-3 h-3 rounded-full"
              style={{
                backgroundColor: repoColors[idx],
                boxShadow: `0 0 4px ${repoColors[idx]}60`,
              }}
            />
            <span className="text-xs text-foreground">{repo.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ComparisonCharts({ repos, repoColors }: ComparisonChartsProps) {
  return (
    <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-destructive/20">
        <h2
          className="text-lg font-bold text-foreground"
          style={{ textShadow: "var(--glow-muted)" }}
        >
          Visual Charts
        </h2>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left: Bar Charts */}
        <div className="flex flex-col gap-6">
          <BarChart
            repos={repos}
            repoColors={repoColors}
            label="Stars"
            getValue={(r) => r.stargazersCount}
          />
          <BarChart
            repos={repos}
            repoColors={repoColors}
            label="Forks"
            getValue={(r) => r.forksCount}
          />
          <BarChart
            repos={repos}
            repoColors={repoColors}
            label="Open Issues"
            getValue={(r) => r.openIssuesCount}
          />
        </div>

        {/* Right: Radar Chart */}
        <div className="flex items-center justify-center">
          <RadarChart repos={repos} repoColors={repoColors} />
        </div>
      </div>
    </div>
  );
}
