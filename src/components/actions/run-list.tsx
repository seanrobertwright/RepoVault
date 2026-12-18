"use client";
import { Link } from "@/shell/link";
import { useWorkflowRuns } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";
import { fromGitHub } from "@/lib/github-json";

interface RunListProps {
  owner: string;
  repo: string;
  workflowId?: string;
}

export function RunList({ owner, repo, workflowId }: RunListProps) {
  const { data, isLoading, error } = useWorkflowRuns(owner, repo, { workflowId });

  if (isLoading) return <div className="p-4 text-gray-400">Loading runs...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load runs</div>;

  const runs = (data?.workflow_runs ?? []).map((run) =>
    fromGitHub<{
      id: number; name: string; status: string; conclusion: string | null;
      head_branch: string; event: string; created_at: string;
      run_number: number; actor: { login: string; avatar_url: string };
      head_commit?: { message: string };
    }>(run),
  );

  return (
    <div className="divide-y divide-gray-800">
      {runs.map((run) => (
        <Link
          key={run.id}
          href={`/${owner}/${repo}/actions/runs/${run.id}`}
          className="flex items-center gap-4 px-4 py-3 hover:bg-gray-800/50"
        >
          <RunStatusBadge status={run.status} conclusion={run.conclusion} />
          <div className="flex-1 min-w-0">
            <div className="text-white truncate">
              {run.head_commit?.message?.split("\n")[0] || run.name}
            </div>
            <div className="text-sm text-gray-500">
              #{run.run_number} · {run.event} · {run.head_branch} · {run.actor.login}
            </div>
          </div>
          <div className="text-sm text-gray-500 whitespace-nowrap">
            {new Date(run.created_at).toLocaleDateString()}
          </div>
        </Link>
      ))}
      {runs.length === 0 && (
        <div className="p-8 text-center text-gray-500">No workflow runs found</div>
      )}
    </div>
  );
}
