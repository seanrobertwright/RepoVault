"use client";

import { useState, useEffect } from "react";
import {
  Shield,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
  Package,
  Bug,
  Search,
  Info,
  ShieldOff,
} from "lucide-react";

type FeatureStatus = "ok" | "not_enabled" | "no_access" | "error";

interface DependabotAlert {
  number: number;
  state: string;
  package: { name: string; ecosystem: string } | null;
  severity: string;
  summary: string;
  url: string;
}

interface CodeScanningAlert {
  number: number;
  state: string;
  rule: string;
  severity: string;
  tool: string;
  url: string;
}

interface SbomPackage {
  name: string;
  version: string;
  ecosystem: string;
}

interface SecurityResponse {
  dependabot: {
    status: FeatureStatus;
    message?: string;
    total: number;
    bySeverity: Record<string, number>;
    alerts: DependabotAlert[];
  };
  codeScanning: {
    status: FeatureStatus;
    message?: string;
    total: number;
    alerts: CodeScanningAlert[];
  };
  sbom: {
    status: FeatureStatus;
    message?: string;
    packages: SbomPackage[];
  } | null;
}

interface SecurityTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

const SEVERITY_STYLES: Record<
  string,
  { bg: string; border: string; text: string }
> = {
  critical: {
    bg: "bg-destructive/15",
    border: "border-destructive/40",
    text: "text-destructive",
  },
  high: {
    bg: "bg-chart-3/15",
    border: "border-chart-3/40",
    text: "text-chart-3",
  },
  medium: {
    bg: "bg-chart-1/15",
    border: "border-chart-1/40",
    text: "text-chart-1",
  },
  low: {
    bg: "bg-chart-2/15",
    border: "border-chart-2/40",
    text: "text-chart-2",
  },
};

function SeverityBadge({ severity }: { severity: string }) {
  const s = SEVERITY_STYLES[severity] || SEVERITY_STYLES.low;
  return (
    <span
      className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${s.bg} ${s.border} ${s.text}`}
    >
      {severity.charAt(0).toUpperCase() + severity.slice(1)}
    </span>
  );
}

function FeatureNotEnabled({
  feature,
  message,
  owner,
  name,
}: {
  feature: string;
  message?: string;
  owner: string;
  name: string;
}) {
  const settingsUrl = `https://github.com/${owner}/${name}/settings/security_analysis`;
  return (
    <div className="flex flex-col items-center gap-2 py-4 text-center">
      <ShieldOff className="w-5 h-5 text-muted-foreground/50" />
      <p className="text-xs text-muted-foreground">
        {message || `${feature} is not enabled for this repository.`}
      </p>
      <a
        href={settingsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      >
        Enable in GitHub Settings
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}

export function SecurityTab({
  owner,
  name,
  onRateLimitUpdate,
}: SecurityTabProps) {
  const [data, setData] = useState<SecurityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchSecurity() {
      setLoading(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/github/security?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
          { credentials: "include" }
        );

        if (onRateLimitUpdate) {
          const remaining = parseInt(
            res.headers.get("x-ratelimit-remaining") || "5000"
          );
          const reset = parseInt(
            res.headers.get("x-ratelimit-reset") || "0"
          );
          onRateLimitUpdate(remaining, reset);
        }

        if (!res.ok) {
          throw new Error(`Error ${res.status}`);
        }

        const json = await res.json();
        if (!cancelled) {
          setData(json);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load security data"
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchSecurity();
    return () => {
      cancelled = true;
    };
  }, [owner, name, onRateLimitUpdate]);

  if (loading) {
    return (
      <div className="p-6 flex flex-col gap-4">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="bg-card border border-border rounded-xl p-4 animate-pulse"
          >
            <div className="h-5 bg-muted rounded w-1/4 mb-3" />
            <div className="flex flex-col gap-2">
              {[...Array(3)].map((_, j) => (
                <div key={j} className="h-4 bg-muted rounded w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          {error}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <Shield className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm font-medium">No security data available</p>
      </div>
    );
  }

  // Check if ALL features are unavailable (not just empty)
  const allUnavailable =
    data.dependabot.status !== "ok" &&
    data.codeScanning.status !== "ok" &&
    (!data.sbom || data.sbom.status !== "ok");

  const allEmptyButOk =
    data.dependabot.status === "ok" &&
    data.dependabot.total === 0 &&
    data.codeScanning.status === "ok" &&
    data.codeScanning.total === 0 &&
    (!data.sbom?.packages.length || data.sbom.status !== "ok");

  return (
    <div className="p-4 flex flex-col gap-4">
      {/* Status banner when features aren't enabled */}
      {allUnavailable && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-chart-1/10 border border-chart-1/20">
          <Info className="w-4 h-4 text-chart-1 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">
              Security features not configured
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Enable Dependabot alerts, code scanning, or the dependency graph
              in your repository&apos;s{" "}
              <a
                href={`https://github.com/${owner}/${name}/settings/security_analysis`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                security settings
              </a>{" "}
              to see data here.
            </p>
          </div>
        </div>
      )}

      {/* All clean banner */}
      {allEmptyButOk && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-green-500/10 border border-green-500/20">
          <Shield className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">
              No security issues found
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Dependabot and code scanning are enabled with no open alerts.
            </p>
          </div>
        </div>
      )}

      {/* Dependabot Alerts */}
      <CollapsibleSection
        title="Dependabot Alerts"
        icon={<AlertTriangle className="w-4 h-4" />}
        count={data.dependabot.total}
        status={data.dependabot.status}
        defaultExpanded={
          data.dependabot.status !== "ok" || data.dependabot.total > 0
        }
      >
        {data.dependabot.status !== "ok" ? (
          <FeatureNotEnabled
            feature="Dependabot alerts"
            message={data.dependabot.message}
            owner={owner}
            name={name}
          />
        ) : data.dependabot.total === 0 ? (
          <EmptySection message="No open Dependabot alerts" />
        ) : (
          <>
            {/* Severity summary */}
            <div className="flex gap-2 mb-3 px-1">
              {Object.entries(data.dependabot.bySeverity)
                .filter(([, count]) => count > 0)
                .map(([sev, count]) => (
                  <div key={sev} className="flex items-center gap-1">
                    <SeverityBadge severity={sev} />
                    <span className="text-xs text-muted-foreground">
                      {count}
                    </span>
                  </div>
                ))}
            </div>
            <div className="border border-border rounded-lg overflow-hidden">
              {data.dependabot.alerts.map((alert) => (
                <div
                  key={alert.number}
                  className="flex items-start gap-3 px-3 py-2.5 border-b border-border/50 last:border-b-0 hover:bg-muted/10 transition-colors"
                >
                  <SeverityBadge severity={alert.severity || "low"} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground leading-snug">
                      {alert.summary}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                      {alert.package && (
                        <span className="font-mono">
                          {alert.package.name}
                        </span>
                      )}
                    </div>
                  </div>
                  {alert.url && (
                    <a
                      href={alert.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground hover:text-primary transition-colors shrink-0 mt-0.5"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </CollapsibleSection>

      {/* Code Scanning Alerts */}
      <CollapsibleSection
        title="Code Scanning"
        icon={<Bug className="w-4 h-4" />}
        count={data.codeScanning.total}
        status={data.codeScanning.status}
        defaultExpanded={
          data.codeScanning.status !== "ok" || data.codeScanning.total > 0
        }
      >
        {data.codeScanning.status !== "ok" ? (
          <FeatureNotEnabled
            feature="Code scanning"
            message={data.codeScanning.message}
            owner={owner}
            name={name}
          />
        ) : data.codeScanning.total === 0 ? (
          <EmptySection message="No open code scanning alerts" />
        ) : (
          <div className="border border-border rounded-lg overflow-hidden">
            {data.codeScanning.alerts.map((alert) => (
              <div
                key={alert.number}
                className="flex items-start gap-3 px-3 py-2.5 border-b border-border/50 last:border-b-0 hover:bg-muted/10 transition-colors"
              >
                <SeverityBadge severity={alert.severity || "low"} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground leading-snug">
                    {alert.rule}
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                    {alert.tool && <span>{alert.tool}</span>}
                    <span
                      className={`px-1 py-0.5 rounded text-[10px] ${
                        alert.state === "open"
                          ? "bg-chart-5/10 text-chart-5"
                          : alert.state === "fixed"
                            ? "bg-chart-5/10 text-chart-5"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {alert.state}
                    </span>
                  </div>
                </div>
                {alert.url && (
                  <a
                    href={alert.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-primary transition-colors shrink-0 mt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Dependency Analysis */}
      <CollapsibleSection
        title="Dependency Analysis"
        icon={<Package className="w-4 h-4" />}
        count={data.sbom?.packages.length || 0}
        status={data.sbom?.status || "not_enabled"}
        defaultExpanded={false}
      >
        {data.sbom?.status !== "ok" ? (
          <FeatureNotEnabled
            feature="Dependency graph"
            message={data.sbom?.message}
            owner={owner}
            name={name}
          />
        ) : !data.sbom?.packages.length ? (
          <EmptySection message="No dependencies found" />
        ) : (
          <DependencyAnalysis
            packages={data.sbom.packages}
            vulnerablePackages={
              new Set(
                data.dependabot.alerts
                  .map((a) => a.package?.name)
                  .filter(Boolean) as string[]
              )
            }
          />
        )}
      </CollapsibleSection>
    </div>
  );
}

function CollapsibleSection({
  title,
  icon,
  count,
  status,
  defaultExpanded,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  status: FeatureStatus;
  defaultExpanded: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
      >
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
        <span className="text-muted-foreground">{icon}</span>
        <span className="text-sm font-semibold text-foreground">{title}</span>
        {status === "ok" ? (
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
            {count}
          </span>
        ) : (
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-chart-1/10 border border-chart-1/20 text-chart-1">
            not enabled
          </span>
        )}
      </button>
      {expanded && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

function EmptySection({ message }: { message: string }) {
  return (
    <div className="text-center py-4 text-xs text-muted-foreground">
      {message}
    </div>
  );
}

function DependencyAnalysis({
  packages,
  vulnerablePackages,
}: {
  packages: SbomPackage[];
  vulnerablePackages: Set<string>;
}) {
  const [filter, setFilter] = useState("");

  // Summarize by ecosystem
  const ecosystemCounts = new Map<string, number>();
  for (const pkg of packages) {
    const eco = pkg.ecosystem || "unknown";
    ecosystemCounts.set(eco, (ecosystemCounts.get(eco) || 0) + 1);
  }

  const filteredPackages = filter
    ? packages.filter(
        (p) =>
          p.name.toLowerCase().includes(filter.toLowerCase()) ||
          p.ecosystem.toLowerCase().includes(filter.toLowerCase())
      )
    : packages;

  return (
    <div>
      {/* Summary */}
      <div className="flex flex-wrap gap-2 mb-3">
        <span className="text-xs px-2 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary">
          {packages.length} total dependencies
        </span>
        {[...ecosystemCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([eco, count]) => (
            <span
              key={eco}
              className="text-xs px-2 py-1 rounded-full bg-muted border border-border text-muted-foreground"
            >
              {eco}: {count}
            </span>
          ))}
      </div>

      {/* Search */}
      <div className="relative mb-3">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <input
          type="text"
          placeholder="Filter dependencies..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full pl-8 pr-3 py-1.5 text-xs bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground/50 outline-none focus:border-primary/40"
        />
      </div>

      {/* Table */}
      <div className="border border-border rounded-lg overflow-hidden max-h-80 overflow-y-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-muted/30 border-b border-border">
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">
                Package
              </th>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">
                Version
              </th>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">
                Ecosystem
              </th>
              <th className="text-center px-3 py-2 font-medium text-muted-foreground w-8"></th>
            </tr>
          </thead>
          <tbody>
            {filteredPackages.slice(0, 100).map((pkg, i) => {
              const isVulnerable = vulnerablePackages.has(pkg.name);
              return (
                <tr
                  key={`${pkg.name}-${i}`}
                  className={`border-b border-border/30 last:border-b-0 ${
                    isVulnerable ? "bg-destructive/5" : "hover:bg-muted/10"
                  } transition-colors`}
                >
                  <td className="px-3 py-1.5 font-mono text-foreground">
                    {pkg.name}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">
                    {pkg.version}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">
                    {pkg.ecosystem}
                  </td>
                  <td className="px-3 py-1.5 text-center">
                    {isVulnerable && (
                      <span title="Has known vulnerability">
                        <AlertCircle className="w-3.5 h-3.5 text-destructive inline-block" />
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filteredPackages.length > 100 && (
          <div className="px-3 py-2 text-center text-xs text-muted-foreground border-t border-border">
            Showing 100 of {filteredPackages.length} packages
          </div>
        )}
      </div>
    </div>
  );
}
