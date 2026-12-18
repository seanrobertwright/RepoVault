"use client";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { BranchList, Checks } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";
import { RequestError } from "@/lib/request-error";

/** A branch as GitHub lists it. */
export interface GitHubBranch {
  name: string;
  protected: boolean;
  commit: { sha: string };
}

/** The first 100 branches, with GitHub's own fields. */
export function branchesOf(list: BranchList): GitHubBranch[] {
  return fromGitHub<GitHubBranch[]>(list.items);
}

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

export function pullRequestQuery(owner: string, repo: string, number: number) {
  return queryOptions({
    queryKey: ["pr", owner, repo, number],
    queryFn: async () => {
      const res = await fetch(prUrl(owner, repo, number));
      if (!res.ok) throw new RequestError("Failed to fetch PR", res.status);
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}

export function usePRDetail(owner: string, repo: string, number: number) {
  return useQuery(pullRequestQuery(owner, repo, number));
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
      const checks: Checks = await res.json();
      return checks;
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

export function useCreatePR() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      title: string;
      body?: string;
      head: string;
      base: string;
      draft?: boolean;
    }) => {
      const res = await fetch("/api/github/pulls/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create PR");
      }
      return res.json();
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["pulls", variables.owner, variables.repo],
      });
    },
  });
}

export function useUpdatePRState(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (state: "open" | "closed") => {
      const res = await fetch(
        `/api/github/pulls/${number}/state?owner=${owner}&repo=${repo}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state }),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update PR state");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["pulls", owner, repo],
      });
    },
  });
}

export function useSubmitReview(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
      body?: string;
      comments?: Array<{
        path: string;
        line: number;
        body: string;
        side?: string;
      }>;
    }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/reviews/submit?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to submit review");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-reviews", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["pr", owner, repo, number],
      });
    },
  });
}

export function useCreateReviewComment(
  owner: string,
  repo: string,
  number: number
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      body: string;
      path: string;
      line: number;
      side?: string;
      commit_id: string;
    }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/reviews/comments?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create comment");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-comments", owner, repo, number],
      });
    },
  });
}

export function useReplyToComment(
  owner: string,
  repo: string,
  number: number
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { body: string; in_reply_to: number }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/comments/reply?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reply");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-comments", owner, repo, number],
      });
    },
  });
}

export function useBranches(owner: string, repo: string) {
  return useQuery({
    queryKey: ["branches", owner, repo],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/branches?owner=${owner}&repo=${repo}`
      );
      if (!res.ok) throw new Error("Failed to fetch branches");
      const list: BranchList = await res.json();
      return { ...list, items: branchesOf(list) };
    },
    staleTime: 5 * 60 * 1000,
  });
}
