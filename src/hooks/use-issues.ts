"use client";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "@/lib/request-error";

export function useIssueList(owner: string, repo: string, state: string = "open", page: number = 1, labels?: string) {
  return useQuery({
    queryKey: ["issues", owner, repo, state, page, labels],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo, state, page: String(page), per_page: "25" });
      if (labels) params.set("labels", labels);
      const res = await fetch(`/api/github/issues?${params}`);
      if (!res.ok) throw new Error("Failed to fetch issues");
      return res.json();
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function issueQuery(owner: string, repo: string, number: number) {
  return queryOptions({
    queryKey: ["issue", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(`/api/github/issues/${number}?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new RequestError("Failed to fetch issue", res.status);
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function useIssueDetail(owner: string, repo: string, number: number) {
  return useQuery(issueQuery(owner, repo, number));
}

export function useIssueComments(owner: string, repo: string, number: number) {
  return useQuery({
    queryKey: ["issue-comments", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(`/api/github/issues/${number}/comments?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new Error("Failed to fetch comments");
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function useLabels(owner: string, repo: string) {
  return useQuery({
    queryKey: ["labels", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/labels?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new Error("Failed to fetch labels");
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });
}

export function useMilestones(owner: string, repo: string) {
  return useQuery({
    queryKey: ["milestones", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/milestones?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new Error("Failed to fetch milestones");
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });
}

export function useCreateIssue(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { title: string; body?: string; labels?: string[]; assignees?: string[]; milestone?: number }) => {
      const res = await fetch(`/api/github/issues/create?owner=${owner}&repo=${repo}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to create issue");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues", owner, repo] });
    },
  });
}

export function useCreateComment(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const res = await fetch(`/api/github/issues/${number}/comments?owner=${owner}&repo=${repo}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) throw new Error("Failed to create comment");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issue-comments", owner, repo, number] });
    },
  });
}

export function useUpdateIssue(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { state?: string; state_reason?: string; title?: string; body?: string; labels?: string[]; assignees?: string[]; milestone?: number | null }) => {
      const res = await fetch(`/api/github/issues/${number}?owner=${owner}&repo=${repo}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to update issue");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issue", owner, repo, number] });
      queryClient.invalidateQueries({ queryKey: ["issues", owner, repo] });
    },
  });
}
