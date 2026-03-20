"use client";

import { useState, useEffect } from "react";

export interface TreeEntry {
  path: string;
  mode: string;
  type: "blob" | "tree" | "commit";
  sha: string;
  size?: number;
  url: string;
}

interface UseRepoTreeResult {
  entries: TreeEntry[];
  loading: boolean;
  error: string | null;
  truncated: boolean;
}

export function useRepoTree(
  owner: string,
  repo: string,
  sha: string
): UseRepoTreeResult {
  const [entries, setEntries] = useState<TreeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    if (!owner || !repo || !sha) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    async function fetchTree() {
      try {
        const res = await fetch(
          `/api/github/tree?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&sha=${encodeURIComponent(sha)}`
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch tree: ${res.status}`);
        }
        const data = await res.json();
        if (!cancelled) {
          setEntries(data.tree || []);
          setTruncated(data.truncated || false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unknown error");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchTree();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, sha]);

  return { entries, loading, error, truncated };
}
