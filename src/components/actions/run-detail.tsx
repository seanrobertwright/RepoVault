"use client";
import { Link } from "@/shell/link";
import { useRun, useRunJobs, useRerunWorkflow, useLoadFailedJobLog } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";
import { AIFailureAnalysis } from "@/components/ai/ai-failure-analysis";
import { fromGitHub } from "@/lib/github-json";

export function RunDetail({ owner, repo, runId }: { owner: string; repo: string; runId: string }) {
  const { data: runAnswer, isLoading: runLoading } = useRun(owner, repo, runId);
  const { data: jobsData, isLoading: jobsLoading } = useRunJobs(owner, repo, runId);
  const rerun = useRerunWorkflow(owner, repo);
  const loadLog = useLoadFailedJobLog(owner, repo, runId);

  if (runLoading || jobsLoading) return <div className="p-4 text-gray-400">Loading run...</div>;
  if (!runAnswer) return <div className="p-4 text-red-400">Run not found</div>;

  const run = fromGitHub<{
    name: string | null; status: string; conclusion: string | null; run_number: number;
    event: string; head_branch: string; updated_at: string; run_started_at?: string;
    actor?: { login: string }; head_commit?: { message?: string } | null;
  }>(runAnswer);
  const jobs = (jobsData?.jobs ?? []).map((job) =>
    fromGitHub<{
      id: number; name: string; status: string; conclusion: string | null;
      started_at: string; completed_at: string | null;
      steps?: { name: string; status: string; conclusion: string | null; number: number }[];
    }>(job),
  );

  function formatDuration(start: string, end: string | null) {
    if (!end) return "running...";
    const ms = new Date(end).getTime() - new Date(start).getTime();
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  return (
    <div>
      {/* Header */}
      <div className="border-b border-gray-800 p-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl text-white font-semibold">
            {run.head_commit?.message?.split("\n")[0] || run.name}
          </h2>
          <div className="flex gap-2">
            <button
              onClick={() => rerun.mutate({ runId })}
              disabled={rerun.isPending}
              className="px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 text-white rounded-md disabled:opacity-50"
            >
              Re-run all
            </button>
            {run.conclusion === "failure" && (
              <button
                onClick={() => rerun.mutate({ runId, action: "rerun-failed" })}
                disabled={rerun.isPending}
                className="px-3 py-1.5 text-sm bg-orange-700 hover:bg-orange-600 text-white rounded-md disabled:opacity-50"
              >
                Re-run failed
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-400">
          <RunStatusBadge status={run.status} conclusion={run.conclusion} />
          <span>#{run.run_number}</span>
          <span>{run.event}</span>
          <span>{run.head_branch}</span>
          <span>{run.actor?.login}</span>
          {run.run_started_at && (
            <span>{formatDuration(run.run_started_at, run.updated_at)}</span>
          )}
        </div>
      </div>

      {/* Jobs DAG */}
      <div className="p-4">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Jobs</h3>
        <div className="space-y-2">
          {jobs.map((job) => (
            <Link
              key={job.id}
              href={`/${owner}/${repo}/actions/runs/${runId}/jobs/${job.id}`}
              className="flex items-center gap-3 p-3 bg-gray-800/50 rounded-lg hover:bg-gray-800"
            >
              <RunStatusBadge status={job.status} conclusion={job.conclusion} />
              <span className="text-white flex-1">{job.name}</span>
              {job.started_at && (
                <span className="text-sm text-gray-500">
                  {formatDuration(job.started_at, job.completed_at)}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      {/* AI Failure Analysis */}
      {run.conclusion === "failure" && (
        <div className="p-4 border-t border-gray-800">
          <h3 className="text-sm font-medium text-gray-400 mb-3">AI Failure Analysis</h3>
          {typeof loadLog.data === "string" ? (
            <AIFailureAnalysis logContent={loadLog.data} workflowName={run.name || "Unknown"} />
          ) : (
            <button
              onClick={() => loadLog.mutate()}
              disabled={loadLog.isPending}
              className="px-3 py-1.5 text-sm bg-red-600/20 border border-red-500/30 text-red-300 rounded-md hover:bg-red-600/30 disabled:opacity-50"
            >
              {loadLog.isPending ? "Fetching logs..." : "Load logs & analyze"}
            </button>
          )}
          {loadLog.isError && (
            <p role="alert" className="mt-2 text-sm text-red-400">
              Couldn&apos;t load the failed job&apos;s log. Try again.
            </p>
          )}
          {loadLog.data === null && (
            <p role="alert" className="mt-2 text-sm text-red-400">
              No failed job found in this run.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
