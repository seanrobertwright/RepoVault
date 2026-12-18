"use client";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { Tree } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";
import { RequestError } from "@/lib/request-error";

export interface TreeEntry {
  path: string; mode: string; type: "blob" | "tree"; sha: string; size?: number;
}
export interface RepoTreeData { sha: string; tree: TreeEntry[]; truncated: boolean; }

/** Every file and folder of a branch. A refused request throws a `RequestError`. */
export const repoTreeQuery = (owner: string, repo: string, sha: string) =>
  queryOptions({
    queryKey: ["tree", owner, repo, sha],
    queryFn: async (): Promise<RepoTreeData> => {
      const res = await fetch(`/api/github/tree?${new URLSearchParams({ owner, repo, sha })}`);
      if (!res.ok) {
        throw new RequestError("Failed to fetch tree", res.status);
      }
      const data: Tree = await res.json();
      return { ...data, tree: data.tree.map((entry) => fromGitHub<TreeEntry>(entry)) };
    },
    staleTime: 30 * 60 * 1000,
  });

export const useRepoTree = (owner: string, repo: string, sha: string) =>
  useQuery(repoTreeQuery(owner, repo, sha));
