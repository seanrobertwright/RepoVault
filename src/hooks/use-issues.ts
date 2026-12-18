"use client";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { GitHubJson, IssueList, IssueUpdate, NewComment, NewIssue } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";
import { RequestError } from "@/lib/request-error";

// GitHub's objects, with the fields the issue pages read. The API passes them on as
// GitHub sent them.

export interface GitHubUser {
  login: string;
  avatar_url: string;
}

export interface GitHubLabel {
  name: string;
  /** Six hex digits, without `#`. */
  color: string;
  description?: string | null;
}

export interface GitHubMilestone {
  number: number;
  title: string;
  open_issues: number;
  closed_issues: number;
}

/** GitHub names a deleted account "ghost", so an issue or comment always has a user. */
export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  state_reason?: string | null;
  body?: string | null;
  user: GitHubUser;
  labels: GitHubLabel[];
  assignees?: GitHubUser[] | null;
  milestone?: GitHubMilestone | null;
  comments: number;
  html_url: string;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}

export interface GitHubIssueComment {
  id: number;
  body: string;
  user: GitHubUser;
  author_association?: string;
  created_at: string;
  reactions?: Record<string, number>;
}

/** A page of issues, with GitHub's issues in the shape the pages read. */
export interface IssuePage extends Omit<IssueList, "items"> {
  items: GitHubIssue[];
}

export function useIssueList(owner: string, repo: string, state: string = "open", page: number = 1, labels?: string) {
  return useQuery({
    queryKey: ["issues", owner, repo, state, page, labels],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo, state, page: String(page), per_page: "25" });
      if (labels) params.set("labels", labels);
      const res = await fetch(`/api/github/issues?${params}`);
      if (!res.ok) throw new Error("Failed to fetch issues");
      const list: IssueList = await res.json();
      return { ...list, items: fromGitHub<GitHubIssue[]>(list.items) } satisfies IssuePage;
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
      const issue: GitHubJson = await res.json();
      return fromGitHub<GitHubIssue>(issue);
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
      const comments: GitHubJson = await res.json();
      return fromGitHub<GitHubIssueComment[]>(comments);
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
      const labels: GitHubJson = await res.json();
      return fromGitHub<GitHubLabel[]>(labels);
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
      const milestones: GitHubJson = await res.json();
      return fromGitHub<GitHubMilestone[]>(milestones);
    },
    staleTime: 10 * 60 * 1000,
  });
}

export function useCreateIssue(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewIssue) => {
      const res = await fetch(`/api/github/issues/create?owner=${owner}&repo=${repo}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body satisfies NewIssue),
      });
      if (!res.ok) throw new Error("Failed to create issue");
      const issue: GitHubJson = await res.json();
      return fromGitHub<GitHubIssue>(issue);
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
        body: JSON.stringify({ body } satisfies NewComment),
      });
      if (!res.ok) throw new Error("Failed to create comment");
      const comment: GitHubJson = await res.json();
      return fromGitHub<GitHubIssueComment>(comment);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issue-comments", owner, repo, number] });
    },
  });
}

export function useUpdateIssue(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: IssueUpdate) => {
      const res = await fetch(`/api/github/issues/${number}?owner=${owner}&repo=${repo}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body satisfies IssueUpdate),
      });
      if (!res.ok) throw new Error("Failed to update issue");
      const issue: GitHubJson = await res.json();
      return fromGitHub<GitHubIssue>(issue);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issue", owner, repo, number] });
      queryClient.invalidateQueries({ queryKey: ["issues", owner, repo] });
    },
  });
}
