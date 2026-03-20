"use client";

import { useState, useEffect, useCallback } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PRItem {
  number: number;
  title: string;
  state: "open" | "closed";
  merged_at: string | null;
  mergedState: "open" | "merged" | "closed";
  html_url: string;
  created_at: string;
  updated_at: string;
  body: string | null;
  draft: boolean;
  labels: Array<{ id: number; name: string; color: string }>;
  user: { login: string; avatar_url: string; html_url: string };
  head: { ref: string; sha: string; label: string };
  base: { ref: string; sha: string; label: string };
  comments: number;
  mergeable: boolean | null;
  mergeable_state: string;
  merged: boolean;
}

export interface PRFile {
  sha: string;
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
  blob_url: string;
  raw_url: string;
}

export interface PRReview {
  id: number;
  user: { login: string; avatar_url: string };
  state: string;
  body: string;
  submitted_at: string;
  html_url: string;
}

export interface PRComment {
  id: number;
  user: { login: string; avatar_url: string };
  body: string;
  created_at: string;
  html_url: string;
}

export interface CheckRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  details_url: string;
  started_at: string;
  completed_at: string | null;
  html_url: string;
}

// ---------------------------------------------------------------------------
// Generic fetch helper
// ---------------------------------------------------------------------------

function useFetch<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(url, { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `Error ${res.status}`);
        }
        return res.json();
      })
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  return { data, loading, error };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function usePRList(
  owner: string,
  repo: string,
  state: string = "open",
  page: number = 1
) {
  const url = `/api/github/pulls?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&state=${state}&page=${page}&per_page=25`;
  const { data, loading, error } = useFetch<{
    items: PRItem[];
    hasMore: boolean;
  }>(url);

  return {
    prs: data?.items ?? [],
    hasMore: data?.hasMore ?? false,
    loading,
    error,
  };
}

export function usePRDetail(owner: string, repo: string, number: number) {
  const url = `/api/github/pulls/${number}?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`;
  const { data, loading, error } = useFetch<PRItem>(url);
  return { pr: data, loading, error };
}

export function usePRFiles(owner: string, repo: string, number: number) {
  const url = `/api/github/pulls/${number}/files?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`;
  const { data, loading, error } = useFetch<PRFile[]>(url);
  return { files: data ?? [], loading, error };
}

export function usePRReviews(owner: string, repo: string, number: number) {
  const url = `/api/github/pulls/${number}/reviews?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`;
  const { data, loading, error } = useFetch<PRReview[]>(url);
  return { reviews: data ?? [], loading, error };
}

export function usePRComments(owner: string, repo: string, number: number) {
  const url = `/api/github/pulls/${number}/comments?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`;
  const { data, loading, error } = useFetch<PRComment[]>(url);
  return { comments: data ?? [], loading, error };
}

export function usePRChecks(owner: string, repo: string, sha: string) {
  const url = sha
    ? `/api/github/checks?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&ref=${encodeURIComponent(sha)}`
    : null;
  const { data, loading, error } = useFetch<{ check_runs: CheckRun[]; total_count: number }>(url);
  return {
    checks: data?.check_runs ?? [],
    totalCount: data?.total_count ?? 0,
    loading,
    error,
  };
}

export function useMergePR() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const merge = useCallback(
    async (
      owner: string,
      repo: string,
      number: number,
      method: "merge" | "squash" | "rebase" = "merge"
    ) => {
      setLoading(true);
      setError(null);
      setSuccess(false);

      try {
        const res = await fetch(
          `/api/github/pulls/${number}/merge?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
          {
            method: "PUT",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ merge_method: method }),
          }
        );

        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `Merge failed (${res.status})`);
        }

        setSuccess(true);
      } catch (err: unknown) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { merge, loading, error, success };
}
