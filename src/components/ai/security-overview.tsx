"use client";
import { useQuery } from "@tanstack/react-query";
import { Shield, AlertTriangle, Bug } from "lucide-react";
import type { SecurityOverview as SecurityOverviewData } from "@/generated/api-types";

export function SecurityOverview({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["security", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/security?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new Error("Failed to fetch security data");
      return res.json() as Promise<SecurityOverviewData>;
    },
    staleTime: 10 * 60 * 1000,
  });

  if (isLoading) return <div className="p-4 text-gray-400">Loading security data...</div>;
  if (error) return null; // Silently fail — many repos don't have security features enabled

  const dep = data?.dependabot;
  const code = data?.codeScanning;

  if (!dep?.total && !code?.total) return null;

  const SEVERITY_COLORS: Record<string, string> = {
    critical: "text-red-500", high: "text-red-400", medium: "text-yellow-400", low: "text-gray-400",
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
        <Shield className="w-4 h-4" /> Security
      </h3>

      {dep && dep.total > 0 && (
        <div className="mb-4">
          <div className="flex items-center gap-2 text-sm text-white mb-2">
            <AlertTriangle className="w-4 h-4 text-yellow-400" />
            {dep.total} Dependabot Alert{dep.total !== 1 ? "s" : ""}
          </div>
          <div className="flex gap-3 text-xs">
            {Object.entries(dep.bySeverity).map(([sev, count]) =>
              count > 0 ? (
                <span key={sev} className={SEVERITY_COLORS[sev] || "text-gray-400"}>
                  {count} {sev}
                </span>
              ) : null
            )}
          </div>
          <div className="mt-2 space-y-1">
            {dep.alerts.slice(0, 5).map((a) => (
              <a key={a.number} href={a.url ?? undefined} target="_blank" rel="noopener noreferrer"
                className="block text-sm text-gray-300 hover:text-white truncate">
                <span className={`${SEVERITY_COLORS[a.severity ?? ""]} mr-1`}>●</span>
                {a.summary || `Alert #${a.number}`}
              </a>
            ))}
          </div>
        </div>
      )}

      {code && code.total > 0 && (
        <div>
          <div className="flex items-center gap-2 text-sm text-white mb-2">
            <Bug className="w-4 h-4 text-orange-400" />
            {code.total} Code Scanning Alert{code.total !== 1 ? "s" : ""}
          </div>
          <div className="mt-2 space-y-1">
            {code.alerts.slice(0, 5).map((a) => (
              <a key={a.number} href={a.url ?? undefined} target="_blank" rel="noopener noreferrer"
                className="block text-sm text-gray-300 hover:text-white truncate">
                <span className={`${SEVERITY_COLORS[a.severity ?? ""] || "text-gray-400"} mr-1`}>●</span>
                {a.rule || `Alert #${a.number}`}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
