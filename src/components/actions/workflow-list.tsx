"use client";
import Link from "next/link";
import { useWorkflows } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";

export function WorkflowList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useWorkflows(owner, repo);

  if (isLoading) return <div className="p-4 text-gray-400">Loading workflows...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load workflows</div>;

  const workflows = data?.workflows || [];

  return (
    <div className="divide-y divide-gray-800">
      {workflows.map((wf: { id: number; name: string; state: string; path: string }) => (
        <Link
          key={wf.id}
          href={`/${owner}/${repo}/actions/workflows/${wf.id}`}
          className="flex items-center justify-between px-4 py-3 hover:bg-gray-800/50"
        >
          <div>
            <div className="text-white font-medium">{wf.name}</div>
            <div className="text-sm text-gray-500">{wf.path}</div>
          </div>
          <span className={`text-sm ${wf.state === "active" ? "text-green-400" : "text-gray-500"}`}>
            {wf.state}
          </span>
        </Link>
      ))}
      {workflows.length === 0 && (
        <div className="p-8 text-center text-gray-500">No workflows found</div>
      )}
    </div>
  );
}
