"use client";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { RepoDetails } from "@/generated/api-types";
import { RequestError } from "@/lib/request-error";

export type { RepoDetails };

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
      const details: RepoDetails = await res.json();
      return details;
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
