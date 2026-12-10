"use client";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { RequestError } from "@/lib/request-error";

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

/** What GitHub says about a repo. A refused request throws a `RequestError`. */
export const repoDetailsQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ["repo-details", owner, repo],
    queryFn: async (): Promise<RepoDetails> => {
      const res = await fetch(
        `/api/github/repo?fullName=${encodeURIComponent(`${owner}/${repo}`)}`,
        { credentials: "include" },
      );
      if (!res.ok) {
        throw new RequestError("Failed to fetch the repo's details", res.status);
      }
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

/**
 * Asks again on every visit to the repo, because syncing a fork or closing an issue
 * changes the answer.
 */
export const useRepoDetails = (owner: string, repo: string) =>
  useQuery({ ...repoDetailsQuery(owner, repo), staleTime: 0 });
