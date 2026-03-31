"use client";
import { useQuery } from "@tanstack/react-query";

export interface CommitFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

export interface CommitDetail {
  sha: string;
  message: string;
  author: {
    name: string | null;
    email: string | null;
    date: string | null;
    avatar_url: string | null;
    login: string | null;
  };
  committer: {
    name: string | null;
    date: string | null;
    login: string | null;
  };
  stats: {
    additions: number;
    deletions: number;
    total: number;
  } | null;
  files: CommitFile[];
  html_url: string;
}

export function useCommitDetail(
  owner: string,
  name: string,
  sha: string | null,
  options?: {
    onRateLimitUpdate?: (remaining: number, reset: number) => void;
  }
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
      return res.json();
    },
    enabled: !!sha,
    staleTime: 5 * 60 * 1000,
  });
}
