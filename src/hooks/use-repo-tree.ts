"use client";
import { queryOptions, useQuery } from "@tanstack/react-query";

export interface TreeEntry {
  path: string; mode: string; type: "blob" | "tree"; sha: string; size?: number;
}
export interface RepoTreeData { sha: string; tree: TreeEntry[]; truncated: boolean; }

/** Every file and folder of a branch. A refused request carries the answer's `status`. */
export const repoTreeQuery = (owner: string, repo: string, sha: string) =>
  queryOptions({
    queryKey: ["tree", owner, repo, sha],
    queryFn: async (): Promise<RepoTreeData> => {
      const res = await fetch(`/api/github/tree?${new URLSearchParams({ owner, repo, sha })}`);
      if (!res.ok) {
        throw Object.assign(new Error("Failed to fetch tree"), { status: res.status });
      }
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
  });

export const useRepoTree = (owner: string, repo: string, sha: string) =>
  useQuery(repoTreeQuery(owner, repo, sha));
