"use client";
import { useState } from "react";
import Link from "next/link";
import { useRun, useRunJobs, useRerunWorkflow } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";
import { AIFailureAnalysis } from "@/components/ai/ai-failure-analysis";

export function RunDetail({ owner, repo, runId }: { owner: string; repo: string; runId: string }) {
  const { data: run, isLoading: runLoading } = useRun(owner, repo, runId);
  const { data: jobsData, isLoading: jobsLoading } = useRunJobs(owner, repo, runId);
  const rerun = useRerunWorkflow(owner, repo);
  const [failureLogs, setFailureLogs] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);

  if (runLoading || jobsLoading) return <div className="p-4 text-gray-400">Loading run...</div>;
  if (!run) return <div className="p-4 text-red-400">Run not found</div>;

  const jobs = jobsData?.jobs || [];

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
          {jobs.map((job: {
            id: number; name: string; status: string; conclusion: string | null;
            started_at: string; completed_at: string | null;
            steps?: { name: string; status: string; conclusion: string | null; number: number }[];
          }) => (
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
          {failureLogs === null ? (
            <button
              onClick={async () => {
                setLogsLoading(true);
                try {
                  const failedJob = jobs.find((j: { conclusion: string | null }) => j.conclusion === "failure");
                  if (failedJob) {
                    const res = await fetch(`/api/viewer/${owner}/${repo}/actions/jobs/${(failedJob as { id: number }).id}/logs`);
                    if (res.ok) {
                      const data = await res.json();
                      setFailureLogs(typeof data === "string" ? data : (data.content || JSON.stringify(data)));
                    } else {
                      setFailureLogs("Failed to fetch logs. You can still analyze manually.");
                    }
                  } else {
                    setFailureLogs("No failed job found in this run.");
                  }
                } catch {
                  setFailureLogs("Failed to fetch logs.");
                } finally {
                  setLogsLoading(false);
                }
              }}
              disabled={logsLoading}
              className="px-3 py-1.5 text-sm bg-red-600/20 border border-red-500/30 text-red-300 rounded-md hover:bg-red-600/30 disabled:opacity-50"
            >
              {logsLoading ? "Fetching logs..." : "Load logs & analyze"}
            </button>
          ) : (
            <AIFailureAnalysis logContent={failureLogs} workflowName={run.name || "Unknown"} />
          )}
        </div>
      )}
    </div>
  );
}
