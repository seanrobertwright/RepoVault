"use client";

import { Link } from "@/shell/link";
import {
  RefreshCw,
  AlertTriangle,
  Zap,
  Loader2,
  Trash2,
  Puzzle,
  ClipboardCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SeverityCounts } from "@/lib/security/types";

// ---------- Types ----------

export interface ReportSummary {
  id: string;
  repoName: string;
  repoUrl: string;
  isExternal: boolean;
  preset: string;
  selectedTests: string;
  status: string;
  score: number | null;
  grade: string | null;
  severityCounts: SeverityCounts | null;
  testsPassed: number | null;
  testsFailed: number | null;
  totalTests: number;
  completedTests: number;
  topConcern: string | null;
  reviewedScore: number | null;
  reviewedGrade: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ReportCardProps {
  report: ReportSummary;
  stalenessDays: number;
  onRedo: (report: ReportSummary) => void;
  onDelete: (report: ReportSummary) => void;
}

// ---------- Constants ----------

const TRAFFIC_LIGHT: Record<string, { color: string; glow: string; border: string; bg: string; label: string }> = {
  critical: {
    color: "bg-red-500",
    glow: "0 0 10px rgba(239,68,68,0.5)",
    border: "border-l-red-500",
    bg: "text-red-400",
    label: "CRITICAL",
  },
  warning: {
    color: "bg-yellow-500",
    glow: "0 0 10px rgba(234,179,8,0.5)",
    border: "border-l-yellow-500",
    bg: "text-yellow-400",
    label: "WARNING",
  },
  healthy: {
    color: "bg-green-500",
    glow: "0 0 10px rgba(34,197,94,0.5)",
    border: "border-l-green-500",
    bg: "text-green-400",
    label: "HEALTHY",
  },
  failed: {
    color: "bg-red-800",
    glow: "0 0 10px rgba(153,27,27,0.5)",
    border: "border-l-red-800",
    bg: "text-red-300",
    label: "FAILED",
  },
  "in-progress": {
    color: "bg-purple-500",
    glow: "0 0 10px rgba(168,85,247,0.5)",
    border: "border-l-purple-500",
    bg: "text-purple-400",
    label: "IN PROGRESS",
  },
};

const SCORE_COLORS: Record<string, string> = {
  critical: "text-red-400",
  warning: "text-yellow-400",
  healthy: "text-green-400",
  failed: "text-red-300",
  "in-progress": "text-purple-400",
};

// ---------- Helpers ----------

function relativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return "1 day ago";
  return `${diffDays} days ago`;
}

function isStale(dateStr: string, thresholdDays: number): boolean {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return diffMs > thresholdDays * 86_400_000;
}

function getTrafficKey(report: ReportSummary): string {
  if (report.status === "pending" || report.status === "running") return "in-progress";
  if (report.status === "failed") return "failed";
  return report.grade ?? "healthy";
}

// ---------- Component ----------

export function ReportCard({ report, stalenessDays, onRedo, onDelete }: ReportCardProps) {
  const trafficKey = getTrafficKey(report);
  const traffic = TRAFFIC_LIGHT[trafficKey] ?? TRAFFIC_LIGHT.healthy;
  const stale = isStale(report.createdAt, stalenessDays);
  const inProgress = trafficKey === "in-progress";
  const progressPct = report.totalTests > 0
    ? Math.round((report.completedTests / report.totalTests) * 100)
    : 0;

  return (
    <Link
      href={`/security/reports/${report.id}`}
      className={cn(
        "group block bg-card border border-border rounded-xl overflow-hidden transition-all hover:bg-muted/30 hover:shadow-md border-l-4",
        traffic.border
      )}
    >
      <div className="p-4 flex items-start gap-4">
        {/* Traffic light / spinner */}
        <div className="shrink-0 pt-1">
          {inProgress ? (
            <Loader2 className="size-6 text-purple-400 animate-spin" />
          ) : (
            <div
              className={cn("size-4 rounded-full mt-1", traffic.color)}
              style={{ boxShadow: traffic.glow }}
            />
          )}
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {/* Repo name + severity badge */}
          <div className="flex items-center gap-2 mb-1">
            <span className="font-semibold text-foreground truncate">
              {report.repoName}
            </span>
            <span
              className={cn(
                "text-[10px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider",
                trafficKey === "critical" && "bg-red-500/15 text-red-400",
                trafficKey === "warning" && "bg-yellow-500/15 text-yellow-400",
                trafficKey === "healthy" && "bg-green-500/15 text-green-400",
                trafficKey === "in-progress" && "bg-purple-500/15 text-purple-400"
              )}
            >
              {traffic.label}
            </span>
            {/* Skill audit badge */}
            {report.selectedTests && report.selectedTests.includes("skill-audit") && (
              <span className="flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-400">
                <Puzzle className="size-2.5" />
                Skills
              </span>
            )}
            {/* Reviewed badge */}
            {report.reviewedAt && (
              <span className="flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400">
                <ClipboardCheck className="size-2.5" />
                Reviewed
              </span>
            )}
          </div>

          {/* Age + stale indicator */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
            <span>{relativeTime(report.createdAt)}</span>
            {stale && !inProgress && (
              <span className="flex items-center gap-1 text-yellow-500">
                <AlertTriangle className="size-3" />
                Stale
              </span>
            )}
            {stale && !inProgress && (
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onRedo(report);
                }}
                className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                title="Re-run report"
              >
                <RefreshCw className="size-3" />
                <span>Redo</span>
              </button>
            )}
          </div>

          {/* In-progress variant */}
          {inProgress && (
            <div className="mb-2">
              <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden mb-1">
                <div
                  className="h-full bg-purple-500 rounded-full transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground">
                {report.completedTests}/{report.totalTests} complete
              </span>
            </div>
          )}

          {/* Stats row (only for completed reports) */}
          {!inProgress && report.severityCounts && (
            <div className="flex items-center gap-3 text-xs mb-2">
              {/* Severity dots */}
              {report.severityCounts.critical > 0 && (
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-red-500" />
                  <span className="text-red-400 font-medium">{report.severityCounts.critical}</span>
                </span>
              )}
              {report.severityCounts.high > 0 && (
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-orange-500" />
                  <span className="text-orange-400 font-medium">{report.severityCounts.high}</span>
                </span>
              )}
              {report.severityCounts.medium > 0 && (
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-yellow-500" />
                  <span className="text-yellow-400 font-medium">{report.severityCounts.medium}</span>
                </span>
              )}

              {/* Tests passed/failed */}
              {report.testsPassed !== null && report.testsFailed !== null && (
                <span className="text-muted-foreground">
                  Tests: <span className="text-green-400">{report.testsPassed}</span>
                  /<span className="text-red-400">{report.testsFailed + report.testsPassed}</span>
                </span>
              )}
            </div>
          )}

          {/* Top concern */}
          {!inProgress && report.topConcern && (
            <div className="flex items-center gap-1.5 text-xs">
              <Zap className={cn("size-3", traffic.bg)} />
              <span className={cn("truncate", traffic.bg)}>
                {report.topConcern}
              </span>
            </div>
          )}
        </div>

        {/* Score + delete */}
        <div className="shrink-0 flex flex-col items-end gap-2">
          {!inProgress && report.score !== null && (
            <div className="text-right">
              <div className={cn("text-3xl font-bold tabular-nums", SCORE_COLORS[report.reviewedGrade ?? trafficKey] ?? "text-foreground")}>
                {report.reviewedScore ?? report.score}
              </div>
              {report.reviewedScore !== null && report.reviewedScore !== report.score && (
                <div className="text-[10px] text-muted-foreground">
                  raw: {report.score}
                </div>
              )}
            </div>
          )}
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete(report);
            }}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all opacity-0 group-hover:opacity-100"
            title={`Delete report for ${report.repoName}`}
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </Link>
  );
}
