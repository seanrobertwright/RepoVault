"use client";
import { useQuery } from "@tanstack/react-query";

export interface FileData {
  type: "file"; name: string; path: string; size: number; sha: string;
  content: string | null; encoding: string;
  downloadUrl: string | null; htmlUrl: string | null;
}

export function useFileContent(owner: string, repo: string, path: string, ref?: string) {
  return useQuery<FileData>({
    queryKey: ["blob", owner, repo, path, ref],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo, path });
      if (ref) params.set("ref", ref);
      const res = await fetch(`/api/github/blob?${params}`);
      if (!res.ok) throw new Error("Failed to fetch file");
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });
}
