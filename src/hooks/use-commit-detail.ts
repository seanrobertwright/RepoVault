"use client";
import { useQuery } from "@tanstack/react-query";
import type { CommitDetail, CommitFile } from "@/generated/api-types";

export type { CommitDetail, CommitFile };

export function useCommitDetail(
  owner: string,
  name: string,
  sha: string | null,
) {
  return useQuery<CommitDetail>({
    queryKey: ["commit-detail", owner, name, sha],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/commits/${sha}?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const detail: CommitDetail = await res.json();
      return detail;
    },
    enabled: !!sha,
    staleTime: 5 * 60 * 1000,
  });
}
