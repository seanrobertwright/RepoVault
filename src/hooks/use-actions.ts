"use client";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./use-api";

function actionsUrl(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return `/api/github/actions/${path}?${qs}`;
}

// --- Queries ---

export function useWorkflows(owner: string, repo: string) {
  return useQuery({
    queryKey: ["workflows", owner, repo],
    queryFn: () => apiFetch(actionsUrl("workflows", { owner, repo })),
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
    queryFn: () => apiFetch(actionsUrl("runs", params)),
    staleTime: 30 * 1000,
  });
}

export function useWorkflowRuns(owner: string, repo: string, opts?: RunFilters) {
  return useQuery(workflowRunsQuery(owner, repo, opts));
}

export function runQuery(owner: string, repo: string, runId: string) {
  return queryOptions({
    queryKey: ["run", owner, repo, runId],
    queryFn: () => apiFetch(actionsUrl(`runs/${runId}`, { owner, repo })),
  });
}

export function useRun(owner: string, repo: string, runId: string) {
  return useQuery({
    ...runQuery(owner, repo, runId),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if ((data as { status: string }).status === "in_progress" || (data as { status: string }).status === "queued") {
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
    queryFn: () => apiFetch(actionsUrl(`runs/${runId}/jobs`, { owner, repo })),
  };
}

export function useRunJobs(owner: string, repo: string, runId: string) {
  return useQuery({
    ...runJobsQuery(owner, repo, runId),
    refetchInterval: (query) => {
      const jobs = (query.state.data as { jobs?: Array<{ status: string }> })?.jobs;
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
    queryFn: () => apiFetch(actionsUrl(`jobs/${jobId}/logs`, params)),
    staleTime: 10 * 1000,
  });
}

export function useArtifacts(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["artifacts", owner, repo, runId],
    queryFn: () => apiFetch(actionsUrl(`runs/${runId}/artifacts`, { owner, repo })),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSecrets(owner: string, repo: string) {
  return useQuery({
    queryKey: ["secrets", owner, repo],
    queryFn: () => apiFetch(actionsUrl("secrets", { owner, repo })),
  });
}

export function useVariables(owner: string, repo: string) {
  return useQuery({
    queryKey: ["variables", owner, repo],
    queryFn: () => apiFetch(actionsUrl("variables", { owner, repo })),
  });
}

export function useEnvironments(owner: string, repo: string) {
  return useQuery({
    queryKey: ["environments", owner, repo],
    queryFn: () => apiFetch(actionsUrl("environments", { owner, repo })),
  });
}

export function useRunners(owner: string, repo: string) {
  return useQuery({
    queryKey: ["runners", owner, repo],
    queryFn: () => apiFetch(actionsUrl("runners", { owner, repo })),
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
      const { jobs } = await queryClient.fetchQuery<{
        jobs: { id: number; conclusion: string | null }[];
      }>({ ...runJobsQuery(owner, repo, runId), staleTime: 0 });
      const failedJob = jobs.find((job) => job.conclusion === "failure");
      if (!failedJob) return null;
      const log = await apiFetch<{ content: string }>(
        actionsUrl(`jobs/${failedJob.id}/logs`, { owner, repo })
      );
      return log.content;
    },
  });
}

export function useDispatchWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { workflow_id: string; ref: string; inputs?: Record<string, string> }) =>
      apiFetch(actionsUrl("dispatch", {}), {
        method: "POST",
        body: JSON.stringify({ owner, repo, ...data }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useRerunWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { runId: string; action?: "rerun" | "rerun-failed" }) =>
      apiFetch(actionsUrl(`runs/${data.runId}`, { owner, repo }), {
        method: "POST",
        body: JSON.stringify({ action: data.action || "rerun" }),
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
      apiFetch(actionsUrl(`runs/${runId}`, { owner, repo }), {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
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
      apiFetch(actionsUrl("secrets", {}), {
        method: "PUT",
        body: JSON.stringify({ owner, repo, ...data }),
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
      apiFetch(actionsUrl("secrets", { owner, repo, name }), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useCreateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; value: string }) =>
      apiFetch(actionsUrl("variables", {}), {
        method: "POST",
        body: JSON.stringify({ owner, repo, ...data }),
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
      apiFetch(actionsUrl("variables", {}), {
        method: "PATCH",
        body: JSON.stringify({ owner, repo, ...data }),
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
      apiFetch(actionsUrl("variables", { owner, repo, name }), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}
