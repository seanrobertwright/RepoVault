"use client";

import { useState, useEffect } from "react";

interface FileContentResult {
  content: string | null;
  encoding: string | null;
  size: number;
  sha: string | null;
  downloadUrl: string | null;
  htmlUrl: string | null;
  loading: boolean;
  error: string | null;
}

export function useFileContent(
  owner: string,
  repo: string,
  path: string,
  ref?: string
): FileContentResult {
  const [state, setState] = useState<FileContentResult>({
    content: null,
    encoding: null,
    size: 0,
    sha: null,
    downloadUrl: null,
    htmlUrl: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    if (!owner || !repo || !path) return;

    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    async function fetchContent() {
      try {
        const params = new URLSearchParams({ owner, repo, path });
        if (ref) params.set("ref", ref);
        const res = await fetch(`/api/github/content?${params}`);
        if (!res.ok) {
          throw new Error(`Failed to fetch content: ${res.status}`);
        }
        const data = await res.json();
        if (!cancelled) {
          setState({
            content: data.content || null,
            encoding: data.encoding || null,
            size: data.size || 0,
            sha: data.sha || null,
            downloadUrl: data.download_url || null,
            htmlUrl: data.html_url || null,
            loading: false,
            error: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err instanceof Error ? err.message : "Unknown error",
          }));
        }
      }
    }

    fetchContent();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, path, ref]);

  return state;
}
