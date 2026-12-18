"use client";
import { useQuery } from "@tanstack/react-query";
import { Activity, Clock, AlertTriangle, Users } from "lucide-react";
import type { Analytics } from "@/generated/api-types";

function MetricCard({ icon: Icon, label, value, subtitle, color }: {
  icon: React.ElementType; label: string; value: string; subtitle: string; color: string;
}) {
  return (
    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${color}`} />
        <span className="text-sm text-gray-400">{label}</span>
      </div>
      <div className="text-2xl font-semibold text-white">{value}</div>
      <div className="text-xs text-gray-500 mt-1">{subtitle}</div>
    </div>
  );
}

export function DORAMetrics({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["dora-metrics", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/analytics?owner=${owner}&repo=${repo}&days=30`);
      if (!res.ok) throw new Error("Failed to fetch metrics");
      return res.json() as Promise<Analytics>;
    },
    staleTime: 60 * 60 * 1000, // 1 hour
  });

  if (isLoading) return <div className="p-4 text-gray-400">Loading metrics...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load metrics</div>;
  if (!data) return null;

  return (
    <div>
      <h3 className="text-sm font-medium text-gray-400 mb-3">DORA Metrics (30 days)</h3>
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          icon={Activity}
          label="Deploy Frequency"
          value={`${data.deploymentFrequency.perWeek}/wk`}
          subtitle={`${data.deploymentFrequency.total} total deployments`}
          color="text-green-400"
        />
        <MetricCard
          icon={Clock}
          label="Lead Time"
          value={data.leadTime.avgHours < 24
            ? `${data.leadTime.avgHours}h`
            : `${Math.round(data.leadTime.avgHours / 24)}d`}
          subtitle={`${data.leadTime.samples} PRs measured`}
          color="text-blue-400"
        />
        <MetricCard
          icon={AlertTriangle}
          label="Change Failure Rate"
          value={`${data.changeFailureRate.rate}%`}
          subtitle={`${data.changeFailureRate.failed}/${data.changeFailureRate.totalDeployments} failed`}
          color={data.changeFailureRate.rate > 15 ? "text-red-400" : "text-yellow-400"}
        />
        <MetricCard
          icon={Users}
          label="Bus Factor"
          value={data.busFactor.factor.toString()}
          subtitle={data.busFactor.topContributors.slice(0, 3).map((c: { name: string }) => c.name).join(", ")}
          color={data.busFactor.factor <= 1 ? "text-red-400" : "text-green-400"}
        />
      </div>
    </div>
  );
}
