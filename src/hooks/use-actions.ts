"use client";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ActionsValue,
  ArtifactDownload,
  ArtifactList,
  EnvironmentList,
  GitHubJson,
  JobList,
  JobLog,
  RunAction,
  RunChange,
  RunnerList,
  SecretList,
  Success,
  VariableList,
  WorkflowDispatch,
  WorkflowList,
  WorkflowRunList,
} from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";
import { apiFetch } from "./use-api";

function actionsUrl(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return `/api/github/actions/${path}?${qs}`;
}

// --- Queries ---

export function useWorkflows(owner: string, repo: string) {
  return useQuery({
    queryKey: ["workflows", owner, repo],
    queryFn: () => apiFetch<WorkflowList>(actionsUrl("workflows", { owner, repo })),
    staleTime: 5 * 60 * 1000,
  });
}

interface RunFilters {
  branch?: string;
  event?: string;
  status?: string;
  workflowId?: string;
  page?: number;
}

export function workflowRunsQuery(owner: string, repo: string, opts?: RunFilters) {
  const params: Record<string, string> = { owner, repo };
  if (opts?.branch) params.branch = opts.branch;
  if (opts?.event) params.event = opts.event;
  if (opts?.status) params.status = opts.status;
  if (opts?.workflowId) params.workflow_id = opts.workflowId;
  if (opts?.page) params.page = opts.page.toString();

  return queryOptions({
    queryKey: ["workflow-runs", owner, repo, opts],
    queryFn: () => apiFetch<WorkflowRunList>(actionsUrl("runs", params)),
    staleTime: 30 * 1000,
  });
}

export function useWorkflowRuns(owner: string, repo: string, opts?: RunFilters) {
  return useQuery(workflowRunsQuery(owner, repo, opts));
}

export function runQuery(owner: string, repo: string, runId: string) {
  return queryOptions({
    queryKey: ["run", owner, repo, runId],
    queryFn: () => apiFetch<GitHubJson>(actionsUrl(`runs/${runId}`, { owner, repo })),
  });
}

export function useRun(owner: string, repo: string, runId: string) {
  return useQuery({
    ...runQuery(owner, repo, runId),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const { status } = fromGitHub<{ status: string }>(data);
      if (status === "in_progress" || status === "queued") {
        return document.visibilityState === "hidden" ? 30000 : 5000;
      }
      return false;
    },
    refetchIntervalInBackground: true,
  });
}

export function runJobsQuery(owner: string, repo: string, runId: string) {
  return {
    queryKey: ["run-jobs", owner, repo, runId],
    queryFn: () => apiFetch<JobList>(actionsUrl(`runs/${runId}/jobs`, { owner, repo })),
  };
}

export function useRunJobs(owner: string, repo: string, runId: string) {
  return useQuery({
    ...runJobsQuery(owner, repo, runId),
    refetchInterval: (query) => {
      const jobs = query.state.data?.jobs.map((job) => fromGitHub<{ status: string }>(job));
      if (!jobs) return false;
      const hasRunning = jobs.some((j) => j.status === "in_progress" || j.status === "queued");
      if (hasRunning) return document.visibilityState === "hidden" ? 30000 : 5000;
      return false;
    },
    refetchIntervalInBackground: true,
  });
}

export function useJobLogs(owner: string, repo: string, jobId: string, tail?: number) {
  const params: Record<string, string> = { owner, repo };
  if (tail) params.tail = tail.toString();

  return useQuery({
    queryKey: ["job-logs", owner, repo, jobId, tail],
    queryFn: () => apiFetch<JobLog>(actionsUrl(`jobs/${jobId}/logs`, params)),
    staleTime: 10 * 1000,
  });
}

export function useArtifacts(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["artifacts", owner, repo, runId],
    queryFn: () => apiFetch<ArtifactList>(actionsUrl(`runs/${runId}/artifacts`, { owner, repo })),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSecrets(owner: string, repo: string) {
  return useQuery({
    queryKey: ["secrets", owner, repo],
    queryFn: () => apiFetch<SecretList>(actionsUrl("secrets", { owner, repo })),
  });
}

export function useVariables(owner: string, repo: string) {
  return useQuery({
    queryKey: ["variables", owner, repo],
    queryFn: () => apiFetch<VariableList>(actionsUrl("variables", { owner, repo })),
  });
}

export function useEnvironments(owner: string, repo: string) {
  return useQuery({
    queryKey: ["environments", owner, repo],
    queryFn: () => apiFetch<EnvironmentList>(actionsUrl("environments", { owner, repo })),
  });
}

export function useRunners(owner: string, repo: string) {
  return useQuery({
    queryKey: ["runners", owner, repo],
    queryFn: () => apiFetch<RunnerList>(actionsUrl("runners", { owner, repo })),
  });
}

// --- Mutations ---

/**
 * Loads the whole log of the run's first failed job, or null when no job failed.
 * It fetches the jobs again first, so a retry sees jobs that failed since the page loaded.
 */
export function useLoadFailedJobLog(owner: string, repo: string, runId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { jobs } = await queryClient.fetchQuery({ ...runJobsQuery(owner, repo, runId), staleTime: 0 });
      const failedJob = jobs
        .map((job) => fromGitHub<{ id: number; conclusion: string | null }>(job))
        .find((job) => job.conclusion === "failure");
      if (!failedJob) return null;
      const log = await apiFetch<JobLog>(
        actionsUrl(`jobs/${failedJob.id}/logs`, { owner, repo })
      );
      return log.content;
    },
  });
}

/**
 * Asks for an artifact's signed download address, and opens it, where the browser
 * downloads the zip from GitHub. Only an https address is opened.
 */
export function useDownloadArtifact(owner: string, repo: string) {
  return useMutation({
    mutationFn: async (artifactId: number) => {
      const { downloadUrl } = await apiFetch<ArtifactDownload>(
        actionsUrl(`artifacts/${artifactId}`, { owner, repo }),
      );
      if (new URL(downloadUrl).protocol !== "https:") {
        throw new Error("GitHub's download address isn't https");
      }
      window.open(downloadUrl, "_blank", "noopener");
    },
  });
}

export function useDispatchWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { workflow_id: string; ref: string; inputs?: Record<string, string> }) =>
      apiFetch<Success>(actionsUrl("dispatch", {}), {
        method: "POST",
        body: JSON.stringify({ owner, repo, ...data } satisfies WorkflowDispatch),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useRerunWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { runId: string; action?: Exclude<RunAction, "cancel"> }) =>
      apiFetch<Success>(actionsUrl(`runs/${data.runId}`, { owner, repo }), {
        method: "POST",
        body: JSON.stringify({ action: data.action || "rerun" } satisfies RunChange),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useCancelWorkflowRun(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) =>
      apiFetch<Success>(actionsUrl(`runs/${runId}`, { owner, repo }), {
        method: "POST",
        body: JSON.stringify({ action: "cancel" } satisfies RunChange),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useCreateSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; value: string }) =>
      apiFetch<Success>(actionsUrl("secrets", {}), {
        method: "PUT",
        body: JSON.stringify({ owner, repo, ...data } satisfies ActionsValue),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useDeleteSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<Success>(actionsUrl("secrets", { owner, repo, name }), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useCreateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; value: string }) =>
      apiFetch<Success>(actionsUrl("variables", {}), {
        method: "POST",
        body: JSON.stringify({ owner, repo, ...data } satisfies ActionsValue),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useUpdateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; value: string }) =>
      apiFetch<Success>(actionsUrl("variables", {}), {
        method: "PATCH",
        body: JSON.stringify({ owner, repo, ...data } satisfies ActionsValue),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useDeleteVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<Success>(actionsUrl("variables", { owner, repo, name }), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}
