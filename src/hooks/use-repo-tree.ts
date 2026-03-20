"use client";
import { useQuery } from "@tanstack/react-query";

export interface TreeEntry {
  path: string; mode: string; type: "blob" | "tree"; sha: string; size?: number;
}
interface TreeResponse { sha: string; tree: TreeEntry[]; truncated: boolean; }

export function useRepoTree(owner: string, repo: string, sha: string) {
  return useQuery<TreeResponse>({
    queryKey: ["tree", owner, repo, sha],
    queryFn: async () => {
      const res = await fetch(`/api/github/tree?owner=${owner}&repo=${repo}&sha=${sha}`);
      if (!res.ok) throw new Error("Failed to fetch tree");
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
  });
}
