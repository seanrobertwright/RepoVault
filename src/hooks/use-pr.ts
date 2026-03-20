"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

function prUrl(owner: string, repo: string, number: number, path: string = "") {
  const base = `/api/github/pulls/${number}${path}?owner=${owner}&repo=${repo}`;
  return base;
}

export function usePRList(owner: string, repo: string, state: string = "open", page: number = 1) {
  return useQuery({
    queryKey: ["pulls", owner, repo, state, page],
    queryFn: async () => {
      const res = await fetch(`/api/github/pulls?owner=${owner}&repo=${repo}&state=${state}&page=${page}&per_page=25`);
      if (!res.ok) throw new Error("Failed to fetch PRs");
      return res.json();
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function usePRDetail(owner: string, repo: string, number: number) {
  return useQuery({
    queryKey: ["pr", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(prUrl(owner, repo, number));
      if (!res.ok) throw new Error("Failed to fetch PR");
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function usePRFiles(owner: string, repo: string, number: number) {
  return useQuery({
    queryKey: ["pr-files", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(prUrl(owner, repo, number, "/files"));
      if (!res.ok) throw new Error("Failed to fetch PR files");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function usePRReviews(owner: string, repo: string, number: number) {
  return useQuery({
    queryKey: ["pr-reviews", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(prUrl(owner, repo, number, "/reviews"));
      if (!res.ok) throw new Error("Failed to fetch reviews");
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function usePRComments(owner: string, repo: string, number: number) {
  return useQuery({
    queryKey: ["pr-comments", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(prUrl(owner, repo, number, "/comments"));
      if (!res.ok) throw new Error("Failed to fetch comments");
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function usePRChecks(owner: string, repo: string, sha: string) {
  return useQuery({
    queryKey: ["pr-checks", owner, repo, sha],
    queryFn: async () => {
      const res = await fetch(`/api/github/checks?owner=${owner}&repo=${repo}&ref=${sha}`);
      if (!res.ok) throw new Error("Failed to fetch checks");
      return res.json();
    },
    staleTime: 30 * 1000,
    enabled: !!sha,
  });
}

export function useMergePR(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { merge_method: string; sha: string }) => {
      const res = await fetch(prUrl(owner, repo, number, "/merge"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Merge failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pr", owner, repo, number] });
      queryClient.invalidateQueries({ queryKey: ["pulls", owner, repo] });
    },
  });
}
