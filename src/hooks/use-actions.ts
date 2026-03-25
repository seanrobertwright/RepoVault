"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

function actionsUrl(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return `/api/github/actions/${path}?${qs}`;
}

// --- Queries ---

export function useWorkflows(owner: string, repo: string) {
  return useQuery({
    queryKey: ["workflows", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("workflows", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch workflows");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useWorkflowRuns(
  owner: string,
  repo: string,
  opts?: { branch?: string; event?: string; status?: string; workflowId?: string; page?: number }
) {
  const params: Record<string, string> = { owner, repo };
  if (opts?.branch) params.branch = opts.branch;
  if (opts?.event) params.event = opts.event;
  if (opts?.status) params.status = opts.status;
  if (opts?.workflowId) params.workflow_id = opts.workflowId;
  if (opts?.page) params.page = opts.page.toString();

  return useQuery({
    queryKey: ["workflow-runs", owner, repo, opts],
    queryFn: async () => {
      const res = await fetch(actionsUrl("runs", params));
      if (!res.ok) throw new Error("Failed to fetch runs");
      return res.json();
    },
    staleTime: 30 * 1000,
  });
}

export function useRun(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["run", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch run");
      return res.json();
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if (data.status === "in_progress" || data.status === "queued") {
        return document.visibilityState === "hidden" ? 30000 : 5000;
      }
      return false;
    },
    refetchIntervalInBackground: true,
  });
}

export function useRunJobs(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["run-jobs", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}/jobs`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch jobs");
      return res.json();
    },
    refetchInterval: (query) => {
      const jobs = query.state.data?.jobs;
      if (!jobs) return false;
      const hasRunning = jobs.some((j: { status: string }) => j.status === "in_progress" || j.status === "queued");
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
    queryFn: async () => {
      const res = await fetch(actionsUrl(`jobs/${jobId}/logs`, params));
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    staleTime: 10 * 1000,
  });
}

export function useArtifacts(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["artifacts", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}/artifacts`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch artifacts");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useSecrets(owner: string, repo: string) {
  return useQuery({
    queryKey: ["secrets", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("secrets", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch secrets");
      return res.json();
    },
  });
}

export function useVariables(owner: string, repo: string) {
  return useQuery({
    queryKey: ["variables", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("variables", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch variables");
      return res.json();
    },
  });
}

export function useEnvironments(owner: string, repo: string) {
  return useQuery({
    queryKey: ["environments", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("environments", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch environments");
      return res.json();
    },
  });
}

export function useRunners(owner: string, repo: string) {
  return useQuery({
    queryKey: ["runners", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("runners", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch runners");
      return res.json();
    },
  });
}

// --- Mutations ---

export function useDispatchWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { workflow_id: string; ref: string; inputs?: Record<string, string> }) => {
      const res = await fetch(actionsUrl("dispatch", {}), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to dispatch workflow");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useRerunWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { runId: string; action?: "rerun" | "rerun-failed" }) => {
      const res = await fetch(actionsUrl(`runs/${data.runId}`, { owner, repo }), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: data.action || "rerun" }),
      });
      if (!res.ok) throw new Error("Failed to re-run workflow");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useCancelWorkflowRun(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (runId: string) => {
      const res = await fetch(actionsUrl(`runs/${runId}`, { owner, repo }), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      if (!res.ok) throw new Error("Failed to cancel workflow run");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useCreateSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("secrets", {}), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to create secret");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useDeleteSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch(actionsUrl("secrets", { owner, repo, name }), { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete secret");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useCreateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("variables", {}), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to create variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useUpdateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("variables", {}), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to update variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useDeleteVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch(actionsUrl("variables", { owner, repo, name }), { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}
