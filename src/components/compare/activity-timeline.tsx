"use client";

import { Calendar, Clock, Package } from "lucide-react";
import type { CompareRepoData } from "./types";

interface ActivityTimelineProps {
  repos: CompareRepoData[];
  repoColors: string[];
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "N/A";
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function daysAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return "N/A";
  const diff = Math.floor(
    (Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diff === 0) return "today";
  if (diff === 1) return "1 day ago";
  if (diff < 30) return `${diff} days ago`;
  if (diff < 365) return `${Math.floor(diff / 30)} months ago`;
  return `${Math.floor(diff / 365)} years ago`;
}

export function ActivityTimeline({
  repos,
  repoColors,
}: ActivityTimelineProps) {
  // Calculate timeline range: from the earliest created to now
  const dates = repos
    .flatMap((r) => [r.createdAt, r.lastActivityAt, r.latestReleaseAt])
    .filter(Boolean) as string[];
  if (dates.length === 0) return null;

  const minDate = new Date(
    Math.min(...dates.map((d) => new Date(d).getTime()))
  );
  const maxDate = new Date(); // now
  const totalRange = maxDate.getTime() - minDate.getTime();

  function getPosition(dateStr: string | null | undefined): number | null {
    if (!dateStr || totalRange === 0) return null;
    const t = new Date(dateStr).getTime() - minDate.getTime();
    return Math.max(0, Math.min(100, (t / totalRange) * 100));
  }

  // Generate year markers
  const startYear = minDate.getFullYear();
  const endYear = maxDate.getFullYear();
  const yearMarkers: { year: number; position: number }[] = [];
  for (let y = startYear; y <= endYear; y++) {
    const yearStart = new Date(y, 0, 1).getTime();
    const pos = ((yearStart - minDate.getTime()) / totalRange) * 100;
    if (pos >= 0 && pos <= 100) {
      yearMarkers.push({ year: y, position: pos });
    }
  }

  return (
    <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-destructive/20">
        <h2
          className="text-lg font-bold text-foreground flex items-center gap-2"
          style={{ textShadow: "var(--glow-muted)" }}
        >
          <Clock className="w-5 h-5 text-primary" />
          Activity Timeline
        </h2>
      </div>

      <div className="p-5 flex flex-col gap-6">
        {/* Timeline visualization */}
        <div className="relative">
          {/* Year markers */}
          <div className="relative h-6 mb-2">
            {yearMarkers.map((m) => (
              <span
                key={m.year}
                className="absolute text-[10px] text-muted-foreground -translate-x-1/2"
                style={{ left: `${m.position}%` }}
              >
                {m.year}
              </span>
            ))}
          </div>

          {/* Timeline tracks */}
          {repos.map((repo, idx) => {
            const createdPos = getPosition(repo.createdAt);
            const activityPos = getPosition(repo.lastActivityAt);
            const releasePos = getPosition(repo.latestReleaseAt);

            return (
              <div key={repo.id} className="flex items-center gap-3 mb-3">
                <span
                  className="text-xs font-medium w-24 truncate text-right shrink-0"
                  style={{ color: repoColors[idx] }}
                >
                  {repo.name}
                </span>
                <div className="flex-1 relative h-6">
                  {/* Background track */}
                  <div className="absolute inset-y-0 left-0 right-0 flex items-center">
                    <div className="w-full h-[2px] bg-muted-foreground/10 rounded" />
                  </div>

                  {/* Year grid lines */}
                  {yearMarkers.map((m) => (
                    <div
                      key={m.year}
                      className="absolute top-0 bottom-0 w-[1px] bg-muted-foreground/10"
                      style={{ left: `${m.position}%` }}
                    />
                  ))}

                  {/* Active range bar */}
                  {createdPos !== null && activityPos !== null && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 h-2 rounded-full"
                      style={{
                        left: `${createdPos}%`,
                        width: `${Math.max(activityPos - createdPos, 1)}%`,
                        backgroundColor: `${repoColors[idx]}30`,
                        border: `1px solid ${repoColors[idx]}40`,
                      }}
                    />
                  )}

                  {/* Created dot */}
                  {createdPos !== null && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2"
                      style={{
                        left: `${createdPos}%`,
                        borderColor: repoColors[idx],
                        backgroundColor: "var(--card)",
                        boxShadow: `0 0 6px ${repoColors[idx]}60`,
                      }}
                      title={`Created: ${formatDate(repo.createdAt)}`}
                    />
                  )}

                  {/* Latest release dot */}
                  {releasePos !== null && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-sm rotate-45"
                      style={{
                        left: `${releasePos}%`,
                        backgroundColor: repoColors[idx],
                        boxShadow: `0 0 8px ${repoColors[idx]}80`,
                      }}
                      title={`Release ${repo.latestRelease}: ${formatDate(repo.latestReleaseAt)}`}
                    />
                  )}

                  {/* Last activity dot */}
                  {activityPos !== null && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full"
                      style={{
                        left: `${activityPos}%`,
                        backgroundColor: repoColors[idx],
                        boxShadow: `0 0 10px ${repoColors[idx]}80`,
                      }}
                      title={`Last active: ${formatDate(repo.lastActivityAt)}`}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {/* Legend */}
          <div className="flex items-center gap-6 mt-4 pl-[108px]">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <div className="w-2.5 h-2.5 rounded-full border-2 border-muted-foreground" />
              Created
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <div className="w-2.5 h-2.5 rounded-full bg-muted-foreground" />
              Last Activity
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <div className="w-2.5 h-2.5 rounded-sm rotate-45 bg-muted-foreground" />
              Release
            </div>
          </div>
        </div>

        {/* Detailed activity cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {repos.map((repo, idx) => (
            <div
              key={repo.id}
              className="bg-background rounded-lg p-3 border"
              style={{ borderColor: `${repoColors[idx]}20` }}
            >
              <div className="flex items-center gap-2 mb-2">
                <div
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: repoColors[idx] }}
                />
                <span
                  className="text-sm font-semibold truncate"
                  style={{ color: repoColors[idx] }}
                >
                  {repo.name}
                </span>
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    Created
                  </span>
                  <span className="text-foreground">
                    {formatDate(repo.createdAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Last Active
                  </span>
                  <span className="text-foreground">
                    {daysAgo(repo.lastActivityAt)}
                  </span>
                </div>
                {repo.latestRelease && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground flex items-center gap-1">
                      <Package className="w-3 h-3" />
                      Release
                    </span>
                    <span className="text-chart-5 font-medium">
                      {repo.latestRelease}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <span
                    className={
                      repo.isArchived ? "text-destructive" : "text-chart-5"
                    }
                  >
                    {repo.isArchived ? "Archived" : "Active"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
