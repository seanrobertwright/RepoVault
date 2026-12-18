"use client";
import { useRunners } from "@/hooks/use-actions";
import { Server } from "lucide-react";
import { fromGitHub } from "@/lib/github-json";

export function RunnersList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useRunners(owner, repo);
  if (isLoading) return <div className="p-4 text-gray-400">Loading...</div>;

  const runners = (data?.runners ?? []).map((runner) =>
    fromGitHub<{ id: number; name: string; status: string; os: string; labels: { name: string }[] }>(runner),
  );
  const restricted = Boolean(data?.restricted);

  return (
    <div>
      <div className="p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Self-hosted Runners</h3>
      </div>
      <div className="divide-y divide-gray-800">
        {runners.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-3">
            <Server className="w-4 h-4 text-gray-400" />
            <div className="flex-1">
              <div className="text-white">{r.name}</div>
              <div className="text-xs text-gray-500">
                {r.os} · {r.labels.map(l => l.name).join(", ")}
              </div>
            </div>
            <span className={`text-sm ${r.status === "online" ? "text-green-400" : "text-gray-500"}`}>
              {r.status}
            </span>
          </div>
        ))}
        {runners.length === 0 && (
          <div className="p-4 text-gray-500 text-sm">
            {restricted
              ? "Admin access required to view self-hosted runners"
              : "No self-hosted runners"}
          </div>
        )}
      </div>
    </div>
  );
}
