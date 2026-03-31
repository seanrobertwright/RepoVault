"use client";

import { useState, useMemo } from "react";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  AlertTriangle,
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Bug,
  Package,
  Info,
} from "lucide-react";
import type { RepoSecurityData } from "@/app/(dashboard)/security/security-dashboard-client";

// ---------- Types ----------

type FeatureStatus = "ok" | "not_enabled" | "no_access" | "error";

interface SecurityDashboardProps {
  repos: RepoSecurityData[];
  totalRepos: number;
  scannedCount: number;
  isLoading: boolean;
  onRetry: (fullName: string) => void;
}

interface AggregatedRepo {
  fullName: string;
  owner: string;
  name: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  codeScanning: number;
  total: number;
  dependabotStatus: FeatureStatus;
  codeScanStatus: FeatureStatus;
  scannable: boolean;
  error: string | null;
  loading: boolean;
}

interface CriticalAlert {
  repo: string;
  packageName: string;
  severity: string;
  summary: string;
  url: string;
}

type SortKey =
  | "total"
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "codeScanning"
  | "name";
type SortDir = "asc" | "desc";

// ---------- Constants ----------

const SEVERITY_COLORS: Record<string, string> = {
  critical: "oklch(0.6 0.25 25)",
  high: "oklch(0.7 0.2 55)",
  medium: "oklch(0.8 0.15 85)",
  low: "oklch(0.7 0.1 250)",
};

const SEVERITY_BG: Record<string, string> = {
  critical: "bg-red-500/15 text-red-400",
  high: "bg-orange-500/15 text-orange-400",
  medium: "bg-yellow-500/15 text-yellow-400",
  low: "bg-blue-500/15 text-blue-400",
};

// ---------- Helpers ----------

function aggregateRepos(repos: RepoSecurityData[]): AggregatedRepo[] {
  return repos.map((r) => {
    const sev = r.data?.dependabot?.bySeverity ?? {};
    const critical = sev.critical ?? 0;
    const high = sev.high ?? 0;
    const medium = sev.medium ?? 0;
    const low = sev.low ?? 0;
    const cs = r.data?.codeScanning?.total ?? 0;

    const dependabotStatus: FeatureStatus =
      r.data?.dependabot?.status ?? "error";
    const codeScanStatus: FeatureStatus =
      r.data?.codeScanning?.status ?? "error";

    // A repo is "scannable" if at least one security feature returned ok
    const scannable =
      dependabotStatus === "ok" || codeScanStatus === "ok";

    return {
      fullName: r.fullName,
      owner: r.owner,
      name: r.name,
      critical,
      high,
      medium,
      low,
      codeScanning: cs,
      total: critical + high + medium + low + cs,
      dependabotStatus,
      codeScanStatus,
      scannable,
      error: r.error,
      loading: r.loading,
    };
  });
}

function collectCriticalAlerts(repos: RepoSecurityData[]): CriticalAlert[] {
  const alerts: CriticalAlert[] = [];
  for (const r of repos) {
    if (!r.data) continue;
    for (const a of r.data.dependabot.alerts) {
      alerts.push({
        repo: r.fullName,
        packageName: a.package?.name ?? "unknown",
        severity: a.severity ?? "low",
        summary: a.summary ?? "",
        url: a.url ?? "",
      });
    }
  }
  const severityOrder: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  alerts.sort(
    (a, b) =>
      (severityOrder[a.severity] ?? 4) - (severityOrder[b.severity] ?? 4)
  );
  return alerts.slice(0, 10);
}

// ---------- Sub-components ----------

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
}: {
  label: string;
  value: number | string;
  sub?: string;
  icon: typeof Shield;
  color?: string;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium uppercase tracking-wider">
        <Icon className="size-4" style={color ? { color } : undefined} />
        {label}
      </div>
      <div
        className="text-2xl font-bold text-foreground"
        style={color ? { color } : undefined}
      >
        {value}
      </div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function SeverityBar({
  counts,
}: {
  counts: { critical: number; high: number; medium: number; low: number };
}) {
  const total = counts.critical + counts.high + counts.medium + counts.low;
  if (total === 0) {
    return (
      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="text-sm font-medium text-muted-foreground mb-3">
          Severity Distribution
        </h3>
        <div className="flex items-center justify-center py-4 text-muted-foreground text-sm">
          <ShieldCheck className="size-5 mr-2 text-green-500" />
          No Dependabot alerts
        </div>
      </div>
    );
  }

  const segments = [
    { key: "critical", count: counts.critical, color: SEVERITY_COLORS.critical },
    { key: "high", count: counts.high, color: SEVERITY_COLORS.high },
    { key: "medium", count: counts.medium, color: SEVERITY_COLORS.medium },
    { key: "low", count: counts.low, color: SEVERITY_COLORS.low },
  ].filter((s) => s.count > 0);

  const barWidth = 400;
  const barHeight = 28;
  let x = 0;

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <h3 className="text-sm font-medium text-muted-foreground mb-3">
        Severity Distribution
      </h3>
      <svg
        width="100%"
        height={barHeight}
        viewBox={`0 0 ${barWidth} ${barHeight}`}
        preserveAspectRatio="none"
        className="rounded-md overflow-hidden"
      >
        {segments.map((seg) => {
          const w = (seg.count / total) * barWidth;
          const rect = (
            <rect
              key={seg.key}
              x={x}
              y={0}
              width={w}
              height={barHeight}
              fill={seg.color}
              rx={0}
            />
          );
          x += w;
          return rect;
        })}
      </svg>
      <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
        {segments.map((seg) => (
          <div key={seg.key} className="flex items-center gap-1">
            <div
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: seg.color }}
            />
            <span className="capitalize">{seg.key}</span>
            <span className="font-medium text-foreground">{seg.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  currentSort,
  currentDir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  currentSort: SortKey;
  currentDir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const isActive = currentSort === sortKey;
  return (
    <button
      onClick={() => onSort(sortKey)}
      className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
    >
      {label}
      {isActive ? (
        currentDir === "desc" ? (
          <ArrowDown className="size-3" />
        ) : (
          <ArrowUp className="size-3" />
        )
      ) : (
        <ArrowUpDown className="size-3 opacity-40" />
      )}
    </button>
  );
}

function StatusBadge({ status }: { status: FeatureStatus }) {
  if (status === "ok") return null;
  return (
    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-chart-1/10 border border-chart-1/20 text-chart-1">
      {status === "not_enabled"
        ? "not enabled"
        : status === "no_access"
          ? "no access"
          : "error"}
    </span>
  );
}

function RepoTable({
  repos,
  onRetry,
}: {
  repos: AggregatedRepo[];
  onRetry: (fullName: string) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("total");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const handleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const sorted = useMemo(() => {
    return [...repos].sort((a, b) => {
      let cmp: number;
      if (sortKey === "name") {
        cmp = a.fullName.localeCompare(b.fullName);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === "desc" ? -cmp : cmp;
    });
  }, [repos, sortKey, sortDir]);

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="p-4 border-b border-border">
        <h3 className="text-sm font-medium text-muted-foreground">
          Per-Repo Breakdown
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left p-3 pl-4">
                <SortHeader
                  label="Repository"
                  sortKey="name"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-center p-3">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Status
                </span>
              </th>
              <th className="text-right p-3">
                <SortHeader
                  label="Critical"
                  sortKey="critical"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-right p-3">
                <SortHeader
                  label="High"
                  sortKey="high"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-right p-3">
                <SortHeader
                  label="Medium"
                  sortKey="medium"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-right p-3">
                <SortHeader
                  label="Low"
                  sortKey="low"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-right p-3">
                <SortHeader
                  label="Code Scan"
                  sortKey="codeScanning"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
              <th className="text-right p-3 pr-4">
                <SortHeader
                  label="Total"
                  sortKey="total"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                />
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((repo) => (
              <tr
                key={repo.fullName}
                className="border-b border-border/50 hover:bg-muted/30 transition-colors"
              >
                <td className="p-3 pl-4 font-medium text-foreground">
                  <div className="flex items-center gap-2">
                    {repo.error ? (
                      <button
                        onClick={() => onRetry(repo.fullName)}
                        className="text-destructive hover:text-destructive/80 flex items-center gap-1 text-xs"
                        title="Retry scan"
                      >
                        <RefreshCw className="size-3" />
                      </button>
                    ) : !repo.scannable && !repo.loading ? (
                      <ShieldOff className="size-4 text-muted-foreground/40 shrink-0" />
                    ) : repo.total === 0 && !repo.loading && repo.scannable ? (
                      <ShieldCheck className="size-4 text-green-500 shrink-0" />
                    ) : repo.total > 0 ? (
                      <ShieldAlert className="size-4 text-red-400 shrink-0" />
                    ) : null}
                    <span className="truncate max-w-[200px]">
                      {repo.fullName}
                    </span>
                    {repo.loading && (
                      <span className="text-xs text-muted-foreground animate-pulse">
                        scanning...
                      </span>
                    )}
                    {repo.error && (
                      <span className="text-xs text-destructive">
                        Unable to scan
                      </span>
                    )}
                  </div>
                </td>
                <td className="text-center p-3">
                  {repo.loading ? (
                    <span className="text-xs text-muted-foreground">...</span>
                  ) : repo.error ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-destructive/10 border border-destructive/20 text-destructive">
                      error
                    </span>
                  ) : !repo.scannable ? (
                    <div className="flex items-center justify-center gap-1">
                      <StatusBadge status={repo.dependabotStatus} />
                    </div>
                  ) : (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-green-500/10 border border-green-500/20 text-green-500">
                      scanned
                    </span>
                  )}
                </td>
                <td className="text-right p-3">
                  {repo.scannable ? (
                    <SeverityCell count={repo.critical} severity="critical" />
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
                <td className="text-right p-3">
                  {repo.scannable ? (
                    <SeverityCell count={repo.high} severity="high" />
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
                <td className="text-right p-3">
                  {repo.scannable ? (
                    <SeverityCell count={repo.medium} severity="medium" />
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
                <td className="text-right p-3">
                  {repo.scannable ? (
                    <SeverityCell count={repo.low} severity="low" />
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
                <td className="text-right p-3">
                  {repo.scannable ? (
                    repo.codeScanning > 0 ? (
                      <span className="bg-purple-500/15 text-purple-400 px-2 py-0.5 rounded text-xs font-medium">
                        {repo.codeScanning}
                      </span>
                    ) : repo.codeScanStatus === "ok" ? (
                      <span className="text-muted-foreground/40">0</span>
                    ) : (
                      <span className="text-muted-foreground/30">-</span>
                    )
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
                <td className="text-right p-3 pr-4 font-bold text-foreground">
                  {repo.scannable ? (
                    repo.total > 0 ? (
                      repo.total
                    ) : (
                      <span className="text-muted-foreground/40">0</span>
                    )
                  ) : (
                    <span className="text-muted-foreground/30">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SeverityCell({
  count,
  severity,
}: {
  count: number;
  severity: string;
}) {
  if (count === 0) {
    return <span className="text-muted-foreground/40">0</span>;
  }
  const classes = SEVERITY_BG[severity] ?? "bg-muted text-foreground";
  return (
    <span className={`${classes} px-2 py-0.5 rounded text-xs font-medium`}>
      {count}
    </span>
  );
}

function CriticalAlertsList({ alerts }: { alerts: CriticalAlert[] }) {
  if (alerts.length === 0) return null;

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="p-4 border-b border-border">
        <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
          <AlertTriangle className="size-4 text-red-400" />
          Most Critical Alerts
        </h3>
      </div>
      <div className="divide-y divide-border/50">
        {alerts.map((alert, i) => (
          <div
            key={`${alert.repo}-${i}`}
            className="p-3 px-4 flex items-start gap-3 hover:bg-muted/30 transition-colors"
          >
            <div className="shrink-0 mt-0.5">
              {alert.severity === "critical" ? (
                <ShieldAlert className="size-4 text-red-400" />
              ) : alert.severity === "high" ? (
                <AlertTriangle className="size-4 text-orange-400" />
              ) : (
                <Bug className="size-4 text-yellow-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span
                  className={`text-xs px-1.5 py-0.5 rounded font-medium capitalize ${SEVERITY_BG[alert.severity] ?? "bg-muted text-foreground"}`}
                >
                  {alert.severity}
                </span>
                <span className="text-xs text-muted-foreground truncate">
                  {alert.repo}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Package className="size-3 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium text-foreground">
                  {alert.packageName}
                </span>
              </div>
              {alert.summary && (
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                  {alert.summary}
                </p>
              )}
            </div>
            {alert.url && (
              <a
                href={alert.url}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                title="View on GitHub"
              >
                <ExternalLink className="size-3.5" />
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Progress Ring ----------

function ProgressRing({
  scanned,
  total,
}: {
  scanned: number;
  total: number;
}) {
  const size = 120;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = total > 0 ? Math.round((scanned / total) * 100) : 0;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center py-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="transform -rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: "stroke-dashoffset 0.5s ease",
              filter: "drop-shadow(0 0 6px var(--primary))",
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-foreground">{pct}%</span>
        </div>
      </div>
      <span className="text-xs text-muted-foreground mt-2">
        {scanned} of {total} scanned
      </span>
    </div>
  );
}

// ---------- Skeleton ----------

function SkeletonCard() {
  return (
    <div className="bg-card border border-border rounded-xl p-4 animate-pulse">
      <div className="h-3 w-20 bg-muted rounded mb-2" />
      <div className="h-7 w-12 bg-muted rounded" />
    </div>
  );
}

function SkeletonTable() {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden animate-pulse">
      <div className="p-4 border-b border-border">
        <div className="h-4 w-32 bg-muted rounded" />
      </div>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="p-3 px-4 border-b border-border/50 flex gap-4"
        >
          <div className="h-4 w-40 bg-muted rounded" />
          <div className="h-4 w-8 bg-muted rounded ml-auto" />
          <div className="h-4 w-8 bg-muted rounded" />
          <div className="h-4 w-8 bg-muted rounded" />
        </div>
      ))}
    </div>
  );
}

// ---------- Main Component ----------

export function SecurityDashboard({
  repos,
  totalRepos,
  scannedCount,
  isLoading,
  onRetry,
}: SecurityDashboardProps) {
  const aggregated = useMemo(() => aggregateRepos(repos), [repos]);
  const criticalAlerts = useMemo(() => collectCriticalAlerts(repos), [repos]);

  const totals = useMemo(() => {
    let critical = 0,
      high = 0,
      medium = 0,
      low = 0,
      codeScanning = 0,
      clean = 0,
      scannable = 0,
      notScannable = 0;
    for (const r of aggregated) {
      critical += r.critical;
      high += r.high;
      medium += r.medium;
      low += r.low;
      codeScanning += r.codeScanning;
      if (r.scannable) {
        scannable++;
        if (r.total === 0 && !r.error && !r.loading) clean++;
      } else if (!r.loading && !r.error) {
        notScannable++;
      }
    }
    return { critical, high, medium, low, codeScanning, clean, scannable, notScannable };
  }, [aggregated]);

  // Empty state (no repos at all)
  if (totalRepos === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldCheck className="size-16 text-green-500/40 mb-4" />
        <h2 className="text-lg font-medium text-foreground mb-1">
          No repos in your vault
        </h2>
        <p className="text-sm text-muted-foreground">
          Add repos to your vault to see their security posture.
        </p>
      </div>
    );
  }

  // Loading skeleton (no data yet)
  if (scannedCount === 0 && isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <ProgressRing scanned={0} total={totalRepos} />
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
        <SkeletonTable />
      </div>
    );
  }

  const hasAlerts =
    totals.critical > 0 ||
    totals.high > 0 ||
    totals.medium > 0 ||
    totals.low > 0 ||
    totals.codeScanning > 0;
  const allClean = !hasAlerts && !isLoading;

  return (
    <div className="flex flex-col gap-6">
      {/* Progress ring while scanning */}
      {isLoading && (
        <ProgressRing scanned={scannedCount} total={totalRepos} />
      )}

      {/* Info banner about unscannable repos */}
      {!isLoading && totals.notScannable > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-chart-1/10 border border-chart-1/20">
          <Info className="w-4 h-4 text-chart-1 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">
              {totals.notScannable} of {totalRepos} repos could not be scanned
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              These repos either don&apos;t have Dependabot/code scanning
              enabled, or you don&apos;t have security alert access. Only repos
              you own or have admin access to can be fully scanned. The counts
              below reflect only the {totals.scannable} scannable repos.
            </p>
          </div>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-4">
        <SummaryCard
          label="Repos Scanned"
          value={
            isLoading
              ? `${scannedCount}/${totalRepos}`
              : String(totalRepos)
          }
          icon={Shield}
          sub={isLoading ? "in progress" : undefined}
        />
        <SummaryCard
          label="Scannable"
          value={totals.scannable}
          icon={ShieldCheck}
          sub={`of ${totalRepos} repos`}
          color={totals.scannable > 0 ? "oklch(0.7 0.2 145)" : undefined}
        />
        <SummaryCard
          label="Critical"
          value={totals.critical}
          icon={ShieldAlert}
          color={
            totals.critical > 0 ? SEVERITY_COLORS.critical : undefined
          }
        />
        <SummaryCard
          label="High"
          value={totals.high}
          icon={AlertTriangle}
          color={totals.high > 0 ? SEVERITY_COLORS.high : undefined}
        />
        <SummaryCard
          label="Medium"
          value={totals.medium}
          icon={AlertTriangle}
          color={totals.medium > 0 ? SEVERITY_COLORS.medium : undefined}
        />
        <SummaryCard
          label="Low"
          value={totals.low}
          icon={Bug}
          color={totals.low > 0 ? SEVERITY_COLORS.low : undefined}
        />
        <SummaryCard
          label="Clean Repos"
          value={totals.clean}
          icon={ShieldCheck}
          sub={totals.scannable > 0 ? `of ${totals.scannable} scannable` : undefined}
          color={totals.clean > 0 ? "oklch(0.7 0.2 145)" : undefined}
        />
      </div>

      {/* All-clean banner (only if repos were actually scannable) */}
      {allClean && totals.scannable > 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center bg-card border border-border rounded-xl">
          <ShieldCheck className="size-12 text-green-500 mb-3" />
          <h2 className="text-lg font-medium text-foreground mb-1">
            All Clear
          </h2>
          <p className="text-sm text-muted-foreground">
            No security alerts found across {totals.scannable} scannable
            repos.
          </p>
        </div>
      )}

      {/* No scannable repos at all */}
      {allClean && totals.scannable === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center bg-card border border-border rounded-xl">
          <ShieldOff className="size-12 text-muted-foreground/40 mb-3" />
          <h2 className="text-lg font-medium text-foreground mb-1">
            No Scannable Repos
          </h2>
          <p className="text-sm text-muted-foreground max-w-md">
            None of your vault repos have Dependabot or code scanning enabled,
            or you lack the access needed to view security alerts. Enable
            security features on repos you own to see data here.
          </p>
        </div>
      )}

      {/* Severity breakdown chart */}
      {hasAlerts && (
        <SeverityBar
          counts={{
            critical: totals.critical,
            high: totals.high,
            medium: totals.medium,
            low: totals.low,
          }}
        />
      )}

      {/* Most critical alerts */}
      <CriticalAlertsList alerts={criticalAlerts} />

      {/* Per-repo table */}
      <RepoTable repos={aggregated} onRetry={onRetry} />
    </div>
  );
}
