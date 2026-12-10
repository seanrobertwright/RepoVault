"use client";

import { useState } from "react";
import { activateOnKey } from "@/lib/a11y";
import type { CompareRepoData } from "@/app/(dashboard)/compare/page";
import { formatCount } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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

interface RadarMetric {
  label: string;
  getValue: (r: CompareRepoData) => number;
}

const radarMetrics: RadarMetric[] = [
  { label: "Stars", getValue: (r) => r.stargazersCount },
  { label: "Forks", getValue: (r) => r.forksCount },
  { label: "Issues", getValue: (r) => r.openIssuesCount },
  {
    label: "Activity",
    getValue: (r) => {
      if (!r.lastActivityAt) return 0;
      const daysAgo =
        (Date.now() - new Date(r.lastActivityAt).getTime()) /
        (1000 * 60 * 60 * 24);
      return Math.max(0, 365 - daysAgo);
    },
  },
  {
    label: "Age",
    getValue: (r) => {
      const daysOld =
        (Date.now() - new Date(r.createdAt).getTime()) /
        (1000 * 60 * 60 * 24);
      return daysOld;
    },
  },
];

function formatRadarValue(val: number): string {
  if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
  if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return Math.round(val).toString();
}

function RadarChartSvg({
  repos,
  repoColors,
  size = 300,
  hoveredPoint,
  onPointHover,
}: {
  repos: CompareRepoData[];
  repoColors: string[];
  size?: number;
  hoveredPoint: { repoIdx: number; metricIdx: number } | null;
  onPointHover: (point: { repoIdx: number; metricIdx: number } | null) => void;
}) {
  const numAxes = radarMetrics.length;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.367; // ~110 at 300
  const levels = 4;

  const maxValues = radarMetrics.map((m) =>
    Math.max(...repos.map((r) => m.getValue(r)), 1)
  );

  function polarToCartesian(angle: number, r: number) {
    const a = angle - Math.PI / 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  }

  const angleStep = (2 * Math.PI) / numAxes;
  const gridRadii = Array.from({ length: levels }, (_, l) => (radius * (l + 1)) / levels);

  const axisLines = Array.from({ length: numAxes }, (_, i) => {
    const p = polarToCartesian(i * angleStep, radius);
    return { x1: cx, y1: cy, x2: p.x, y2: p.y };
  });

  const labels = radarMetrics.map((m, i) => {
    const p = polarToCartesian(i * angleStep, radius + size * 0.067);
    return { x: p.x, y: p.y, text: m.label };
  });

  const repoPolygons = repos.map((repo, repoIdx) => {
    const rawValues = radarMetrics.map((m) => m.getValue(repo));
    const dataPoints = radarMetrics.map((_, i) => {
      const normalized = rawValues[i] / maxValues[i];
      return polarToCartesian(i * angleStep, normalized * radius);
    });
    const points = dataPoints.map((p) => `${p.x},${p.y}`).join(" ");
    return { points, dataPoints, rawValues, color: repoColors[repoIdx], name: repo.name };
  });

  const fontSize = size * 0.033;
  const dotRadius = size * 0.01;
  const hitRadius = size * 0.025; // larger invisible hit area

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full">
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

      {gridRadii.map((r, l) => {
        const p = polarToCartesian(0, r);
        const scaledVal = maxValues[0] * ((l + 1) / levels);
        return (
          <text
            key={`scale-${l}`}
            x={p.x + 4}
            y={p.y - 4}
            fill="var(--muted-foreground)"
            fontSize={fontSize * 0.7}
            opacity={0.6}
          >
            {formatRadarValue(scaledVal)}
          </text>
        );
      })}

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

      {/* Data point dots + invisible hit targets */}
      {repoPolygons.map((poly, repoIdx) =>
        poly.dataPoints.map((p, metricIdx) => {
          const isHovered =
            hoveredPoint?.repoIdx === repoIdx &&
            hoveredPoint?.metricIdx === metricIdx;
          return (
            <g key={`dot-${repoIdx}-${metricIdx}`}>
              {/* Visible dot */}
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? dotRadius * 1.8 : dotRadius}
                fill={repoColors[repoIdx]}
                stroke={isHovered ? "var(--foreground)" : "none"}
                strokeWidth={isHovered ? 1.5 : 0}
                style={{ transition: "r 0.15s ease" }}
              />
              {/* Invisible larger hit area */}
              <circle
                cx={p.x}
                cy={p.y}
                r={hitRadius}
                fill="transparent"
                onMouseEnter={() => onPointHover({ repoIdx, metricIdx })}
                onMouseLeave={() => onPointHover(null)}
              />
            </g>
          );
        })
      )}

      {/* Tooltip */}
      {hoveredPoint && (() => {
        const { repoIdx, metricIdx } = hoveredPoint;
        const poly = repoPolygons[repoIdx];
        const p = poly.dataPoints[metricIdx];
        const rawVal = poly.rawValues[metricIdx];
        const metric = radarMetrics[metricIdx];
        const label = `${poly.name}: ${metric.label}`;
        const value = metric.label === "Activity"
          ? `${formatRadarValue(rawVal)} days`
          : metric.label === "Age"
            ? `${formatRadarValue(rawVal)} days`
            : formatRadarValue(rawVal);

        // Position tooltip to the right/left of point depending on position
        const tooltipOnLeft = p.x > cx;
        const tx = tooltipOnLeft ? p.x - 8 : p.x + 8;
        const ty = p.y;
        const anchor = tooltipOnLeft ? "end" : "start";
        const bgWidth = Math.max(label.length, value.length) * (fontSize * 0.55) + 16;
        const bgHeight = fontSize * 3.2;
        const bgX = tooltipOnLeft ? tx - bgWidth : tx;
        const bgY = ty - bgHeight / 2;

        return (
          <g pointerEvents="none">
            <rect
              x={bgX}
              y={bgY}
              width={bgWidth}
              height={bgHeight}
              rx={4}
              fill="var(--popover)"
              stroke={poly.color}
              strokeWidth="1"
              opacity={0.95}
            />
            <text
              x={tooltipOnLeft ? tx - 8 : tx + 8}
              y={ty - fontSize * 0.4}
              textAnchor={anchor}
              fill={poly.color}
              fontSize={fontSize * 0.85}
              fontWeight="600"
            >
              {label}
            </text>
            <text
              x={tooltipOnLeft ? tx - 8 : tx + 8}
              y={ty + fontSize * 0.7}
              textAnchor={anchor}
              fill="var(--foreground)"
              fontSize={fontSize}
              fontWeight="700"
            >
              {value}
            </text>
          </g>
        );
      })()}

      {labels.map((label, i) => (
        <text
          key={i}
          x={label.x}
          y={label.y}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="var(--muted-foreground)"
          fontSize={fontSize}
          fontFamily="inherit"
        >
          {label.text}
        </text>
      ))}
    </svg>
  );
}

function RadarChart({
  repos,
  repoColors,
}: {
  repos: CompareRepoData[];
  repoColors: string[];
}) {
  const [hoveredPoint, setHoveredPoint] = useState<{
    repoIdx: number;
    metricIdx: number;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <div className="flex flex-col items-center gap-4">
        <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          Radar Comparison
        </span>
        <div
          className="w-full max-w-[320px] cursor-pointer transition-opacity hover:opacity-90"
          title="Click to enlarge"
          role="button"
          tabIndex={0}
          aria-label="Enlarge radar chart"
          onClick={() => setModalOpen(true)}
          onKeyDown={activateOnKey(() => setModalOpen(true))}
        >
          <RadarChartSvg
            repos={repos}
            repoColors={repoColors}
            hoveredPoint={hoveredPoint}
            onPointHover={setHoveredPoint}
          />
        </div>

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

      {/* Expanded modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Radar Comparison</DialogTitle>
          </DialogHeader>
          <div className="w-full max-w-[420px] mx-auto">
            <RadarChartSvg
              repos={repos}
              repoColors={repoColors}
              hoveredPoint={hoveredPoint}
              onPointHover={setHoveredPoint}
            />
          </div>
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
                <span className="text-sm text-foreground">{repo.name}</span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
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
