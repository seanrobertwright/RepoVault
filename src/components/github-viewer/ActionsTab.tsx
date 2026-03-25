"use client";

import { useState, useMemo } from "react";
import {
  ArrowLeft,
  Play,
  RotateCcw,
  XCircle,
  GitBranch,
  Clock,
  ExternalLink,
} from "lucide-react";
import {
  useWorkflows,
  useWorkflowRuns,
  useRun,
  useRunJobs,
  useRerunWorkflow,
  useCancelWorkflowRun,
  useJobLogs,
} from "@/hooks/use-actions";
import { RunStatusBadge } from "@/components/actions/run-status-badge";

interface ActionsTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

function formatDuration(start: string, end: string | null): string {
  if (!end) return "running...";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "y", seconds: 31536000 },
    { label: "mo", seconds: 2592000 },
    { label: "d", seconds: 86400 },
    { label: "h", seconds: 3600 },
    { label: "m", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count}${label} ago`;
  }
  return "just now";
}

export function ActionsTab({ owner, name, onRateLimitUpdate }: ActionsTabProps) {
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | undefined>(undefined);

  if (selectedJobId !== null && selectedRunId !== null) {
    return (
      <JobDetailView
        owner={owner}
        repo={name}
        runId={selectedRunId.toString()}
        jobId={selectedJobId.toString()}
        onBack={() => setSelectedJobId(null)}
      />
    );
  }

  if (selectedRunId !== null) {
    return (
      <RunDetailView
        owner={owner}
        repo={name}
        runId={selectedRunId.toString()}
        onBack={() => setSelectedRunId(null)}
        onSelectJob={(jobId) => setSelectedJobId(jobId)}
      />
    );
  }

  return (
    <RunsListView
      owner={owner}
      repo={name}
      workflowId={selectedWorkflowId}
      onSelectRun={(runId) => setSelectedRunId(runId)}
      onFilterWorkflow={(wfId) => setSelectedWorkflowId(wfId)}
    />
  );
}

/* ---------- Runs List ---------- */

function RunsListView({
  owner,
  repo,
  workflowId,
  onSelectRun,
  onFilterWorkflow,
}: {
  owner: string;
  repo: string;
  workflowId?: string;
  onSelectRun: (id: number) => void;
  onFilterWorkflow: (id: string | undefined) => void;
}) {
  const { data: workflowsData, isLoading: wfLoading } = useWorkflows(owner, repo);
  const { data: runsData, isLoading: runsLoading } = useWorkflowRuns(owner, repo, {
    workflowId,
  });

  const workflows = workflowsData?.workflows || [];
  const runs = runsData?.workflow_runs || [];
  const isLoading = wfLoading || runsLoading;

  // Check if any runs are active for auto-refresh indication
  const hasActiveRuns = runs.some(
    (r: { status: string }) => r.status === "in_progress" || r.status === "queued"
  );

  if (isLoading) {
    return (
      <div className="p-4">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-16 bg-card rounded-lg animate-pulse mb-2"
            style={{ animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  return (
    <div>
      {/* Workflow filter bar */}
      {workflows.length > 0 && (
        <div className="border-b border-border px-4 py-2 flex items-center gap-2 flex-wrap">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
            Workflow:
          </span>
          <button
            onClick={() => onFilterWorkflow(undefined)}
            className={`text-xs px-2 py-1 rounded-lg transition-all ${
              !workflowId
                ? "bg-primary/10 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All
          </button>
          {workflows.map(
            (wf: { id: number; name: string; state: string }) => (
              <button
                key={wf.id}
                onClick={() => onFilterWorkflow(wf.id.toString())}
                className={`text-xs px-2 py-1 rounded-lg transition-all ${
                  workflowId === wf.id.toString()
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {wf.name}
              </button>
            )
          )}
        </div>
      )}

      {/* Auto-refresh indicator */}
      {hasActiveRuns && (
        <div className="px-4 py-1.5 text-[10px] text-muted-foreground flex items-center gap-1.5 border-b border-border">
          <span className="w-1.5 h-1.5 rounded-full bg-chart-5 animate-pulse" />
          Auto-refreshing active runs
        </div>
      )}

      {/* Runs list */}
      <div className="divide-y divide-border">
        {runs.map(
          (run: {
            id: number;
            name: string;
            status: string;
            conclusion: string | null;
            head_branch: string;
            event: string;
            created_at: string;
            run_number: number;
            run_started_at?: string;
            updated_at?: string;
            actor: { login: string; avatar_url: string };
            head_commit?: { message: string };
          }) => (
            <button
              key={run.id}
              onClick={() => onSelectRun(run.id)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-card/50 transition-colors text-left"
            >
              <RunStatusBadge
                status={run.status}
                conclusion={run.conclusion}
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-foreground truncate">
                  {run.head_commit?.message?.split("\n")[0] || run.name}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
                  <span>#{run.run_number}</span>
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="w-3 h-3" />
                    {run.head_branch}
                  </span>
                  <span>{run.event}</span>
                  <span>{run.actor.login}</span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground whitespace-nowrap flex flex-col items-end gap-0.5">
                <span>{timeAgo(run.created_at)}</span>
                {run.run_started_at && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatDuration(
                      run.run_started_at,
                      run.status === "completed" ? run.updated_at || null : null
                    )}
                  </span>
                )}
              </div>
            </button>
          )
        )}
        {runs.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Play className="w-10 h-10 opacity-30 mb-3" />
            <p className="text-sm font-medium">No workflow runs found</p>
            <a
              href={`https://github.com/${owner}/${repo}/actions`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary hover:text-primary/80 mt-2 inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              View on GitHub
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Run Detail ---------- */

function RunDetailView({
  owner,
  repo,
  runId,
  onBack,
  onSelectJob,
}: {
  owner: string;
  repo: string;
  runId: string;
  onBack: () => void;
  onSelectJob: (jobId: number) => void;
}) {
  const { data: run, isLoading: runLoading } = useRun(owner, repo, runId);
  const { data: jobsData, isLoading: jobsLoading } = useRunJobs(owner, repo, runId);
  const rerun = useRerunWorkflow(owner, repo);
  const cancel = useCancelWorkflowRun(owner, repo);

  if (runLoading || jobsLoading) {
    return (
      <div className="p-4">
        <div className="h-6 w-32 bg-card rounded animate-pulse mb-4" />
        <div className="h-20 bg-card rounded-lg animate-pulse mb-4" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-14 bg-card rounded-lg animate-pulse mb-2" />
        ))}
      </div>
    );
  }

  if (!run) {
    return (
      <div className="p-4">
        <button onClick={onBack} className="text-sm text-primary hover:text-primary/80 mb-4 inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <div className="text-sm text-destructive">Run not found</div>
      </div>
    );
  }

  const jobs = jobsData?.jobs || [];
  const isActive = run.status === "in_progress" || run.status === "queued";

  return (
    <div>
      {/* Header */}
      <div className="border-b border-border p-4">
        <button
          onClick={onBack}
          className="text-xs text-primary hover:text-primary/80 mb-3 inline-flex items-center gap-1 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> All runs
        </button>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-foreground truncate">
              {run.head_commit?.message?.split("\n")[0] || run.name}
            </h3>
            <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground flex-wrap">
              <RunStatusBadge status={run.status} conclusion={run.conclusion} />
              <span>#{run.run_number}</span>
              <span className="inline-flex items-center gap-1">
                <GitBranch className="w-3 h-3" />
                {run.head_branch}
              </span>
              <span>{run.event}</span>
              <span>{run.actor?.login}</span>
              {run.run_started_at && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDuration(run.run_started_at, run.status === "completed" ? run.updated_at : null)}
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 shrink-0">
            {isActive && (
              <button
                onClick={() => cancel.mutate(runId)}
                disabled={cancel.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-destructive/10 border border-destructive/30 text-destructive hover:bg-destructive/20 transition-all disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancel
              </button>
            )}
            <button
              onClick={() => rerun.mutate({ runId })}
              disabled={rerun.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Re-run all
            </button>
            {run.conclusion === "failure" && (
              <button
                onClick={() => rerun.mutate({ runId, action: "rerun-failed" })}
                disabled={rerun.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-chart-4/10 border border-chart-4/30 text-chart-4 hover:bg-chart-4/20 transition-all disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Re-run failed
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Jobs list */}
      <div className="p-4">
        <h4 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">
          Jobs
        </h4>
        <div className="space-y-2">
          {jobs.map(
            (job: {
              id: number;
              name: string;
              status: string;
              conclusion: string | null;
              started_at: string;
              completed_at: string | null;
            }) => (
              <button
                key={job.id}
                onClick={() => onSelectJob(job.id)}
                className="w-full flex items-center gap-3 p-3 bg-card/50 border border-border rounded-lg hover:bg-card transition-all text-left"
              >
                <RunStatusBadge
                  status={job.status}
                  conclusion={job.conclusion}
                />
                <span className="text-sm text-foreground flex-1 truncate">
                  {job.name}
                </span>
                {job.started_at && (
                  <span className="text-xs text-muted-foreground">
                    {formatDuration(job.started_at, job.completed_at)}
                  </span>
                )}
              </button>
            )
          )}
          {jobs.length === 0 && (
            <div className="text-sm text-muted-foreground py-8 text-center">
              No jobs found for this run
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Job Detail ---------- */

function JobDetailView({
  owner,
  repo,
  runId,
  jobId,
  onBack,
}: {
  owner: string;
  repo: string;
  runId: string;
  jobId: string;
  onBack: () => void;
}) {
  const { data: jobsData, isLoading: jobsLoading } = useRunJobs(owner, repo, runId);
  const [showFullLogs, setShowFullLogs] = useState(false);
  const { data: logsData, isLoading: logsLoading } = useJobLogs(
    owner,
    repo,
    jobId,
    showFullLogs ? undefined : 500
  );
  const [logSearch, setLogSearch] = useState("");

  const job = jobsData?.jobs?.find(
    (j: { id: number }) => j.id === parseInt(jobId)
  );
  const steps = job?.steps || [];

  const filteredLogs = useMemo(() => {
    if (!logsData?.content) return "";
    if (!logSearch) return logsData.content;
    return logsData.content
      .split("\n")
      .filter((line: string) =>
        line.toLowerCase().includes(logSearch.toLowerCase())
      )
      .join("\n");
  }, [logsData?.content, logSearch]);

  if (jobsLoading) {
    return (
      <div className="p-4">
        <div className="h-6 w-32 bg-card rounded animate-pulse mb-4" />
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-10 bg-card rounded-lg animate-pulse mb-2" />
        ))}
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="border-b border-border p-4">
        <button
          onClick={onBack}
          className="text-xs text-primary hover:text-primary/80 mb-3 inline-flex items-center gap-1 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to run
        </button>
        {job ? (
          <div className="flex items-center gap-3">
            <RunStatusBadge status={job.status} conclusion={job.conclusion} />
            <h3 className="text-base font-semibold text-foreground">
              {job.name}
            </h3>
            {job.started_at && (
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatDuration(job.started_at, job.completed_at)}
              </span>
            )}
          </div>
        ) : (
          <div className="text-sm text-destructive">Job not found</div>
        )}
      </div>

      {/* Steps */}
      {steps.length > 0 && (
        <div className="border-b border-border">
          <div className="px-4 py-2">
            <h4 className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Steps
            </h4>
          </div>
          <div className="divide-y divide-border">
            {steps.map(
              (step: {
                name: string;
                status: string;
                conclusion: string | null;
                number: number;
                started_at: string | null;
                completed_at: string | null;
              }) => (
                <div
                  key={step.number}
                  className="flex items-center gap-3 px-4 py-2"
                >
                  <RunStatusBadge
                    status={step.status}
                    conclusion={step.conclusion}
                  />
                  <span className="text-sm text-foreground flex-1 truncate">
                    {step.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Step {step.number}
                  </span>
                  {step.started_at && step.completed_at && (
                    <span className="text-[10px] text-muted-foreground">
                      {formatDuration(step.started_at, step.completed_at)}
                    </span>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Logs */}
      <div>
        <div className="flex items-center gap-3 px-4 py-2 border-b border-border">
          <h4 className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Logs
          </h4>
          {!showFullLogs && logsData?.totalLines && logsData.totalLines > 500 && (
            <button
              onClick={() => setShowFullLogs(true)}
              className="text-xs text-primary hover:text-primary/80 transition-colors"
            >
              Load full log ({logsData.totalLines} lines)
            </button>
          )}
          <div className="flex-1" />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Search logs..."
            className="bg-background border border-border rounded-lg px-2 py-1 text-xs text-foreground w-48 outline-none focus:border-primary/40"
          />
        </div>
        <div className="overflow-auto max-h-[500px] p-4">
          {logsLoading ? (
            <div className="text-sm text-muted-foreground animate-pulse">
              Loading logs...
            </div>
          ) : filteredLogs ? (
            <pre className="text-xs font-mono text-foreground/80 whitespace-pre-wrap break-words leading-relaxed">
              {filteredLogs}
            </pre>
          ) : (
            <div className="text-sm text-muted-foreground">
              No logs available
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
