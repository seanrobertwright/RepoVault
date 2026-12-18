"use client";
import { useRunJobs } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";
import { LogViewer } from "./log-viewer";
import { useActionsUI } from "@/stores/actions-ui";
import { fromGitHub } from "@/lib/github-json";

export function JobDetail({
  owner, repo, runId, jobId,
}: {
  owner: string; repo: string; runId: string; jobId: string;
}) {
  const { data: jobsData, isLoading } = useRunJobs(owner, repo, runId);
  const { toggleStep, expandAllSteps, collapseAllSteps } = useActionsUI();

  if (isLoading) return <div className="p-4 text-gray-400">Loading job...</div>;

  const job = jobsData?.jobs
    .map((answer) =>
      fromGitHub<{
        id: number; name: string; status: string; conclusion: string | null;
        steps?: {
          name: string; status: string; conclusion: string | null; number: number;
          started_at: string | null; completed_at: string | null;
        }[];
      }>(answer),
    )
    .find((j) => j.id === parseInt(jobId));
  if (!job) return <div className="p-4 text-red-400">Job not found</div>;

  const steps = job.steps || [];

  return (
    <div>
      {/* Job Header */}
      <div className="border-b border-gray-800 p-4">
        <div className="flex items-center gap-3 mb-2">
          <RunStatusBadge status={job.status} conclusion={job.conclusion} />
          <h2 className="text-xl text-white font-semibold">{job.name}</h2>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => expandAllSteps(steps.map((s) => s.number.toString()))}
            className="text-xs text-gray-400 hover:text-white"
          >
            Expand all
          </button>
          <button onClick={collapseAllSteps} className="text-xs text-gray-400 hover:text-white">
            Collapse all
          </button>
        </div>
      </div>

      {/* Steps */}
      <div className="divide-y divide-gray-800">
        {steps.map((step) => (
          <div key={step.number}>
            <button
              onClick={() => toggleStep(step.number.toString())}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-gray-800/50 text-left"
            >
              <RunStatusBadge status={step.status} conclusion={step.conclusion} />
              <span className="text-white flex-1">{step.name}</span>
              <span className="text-xs text-gray-500">Step {step.number}</span>
            </button>
          </div>
        ))}
      </div>

      {/* Log Viewer */}
      <div className="border-t border-gray-800">
        <LogViewer owner={owner} repo={repo} jobId={jobId} />
      </div>
    </div>
  );
}
