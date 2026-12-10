"use client";
import { queryOptions, useQuery } from "@tanstack/react-query";

export interface RepoDetails {
  fullName: string;
  description: string | null;
  openIssuesCount: number;
  url: string;
  stargazersCount?: number;
  forksCount?: number;
  isFork?: boolean;
  parentFullName?: string | null;
  defaultBranch?: string | null;
  behindBy?: number | null;
}

/** What GitHub says about a repo. A refused request carries the answer's `status`. */
export const repoDetailsQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ["repo-details", owner, repo],
    queryFn: async (): Promise<RepoDetails> => {
      const res = await fetch(
        `/api/github/repo?fullName=${encodeURIComponent(`${owner}/${repo}`)}`,
        { credentials: "include" },
      );
      if (!res.ok) {
        throw Object.assign(new Error("Failed to fetch the repo's details"), { status: res.status });
      }
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

export const useRepoDetails = (owner: string, repo: string) =>
  useQuery(repoDetailsQuery(owner, repo));
