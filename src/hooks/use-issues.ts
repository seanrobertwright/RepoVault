"use client";

import { useState, useEffect, useCallback } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GitHubLabel {
  id: number;
  name: string;
  color: string;
  description?: string;
}

export interface GitHubMilestone {
  id: number;
  number: number;
  title: string;
  description: string | null;
  state: string;
  open_issues: number;
  closed_issues: number;
}

export interface GitHubUser {
  login: string;
  avatar_url: string;
  html_url: string;
}

export interface GitHubReactions {
  "+1": number;
  "-1": number;
  laugh: number;
  hooray: number;
  confused: number;
  heart: number;
  rocket: number;
  eyes: number;
}

export interface GitHubIssue {
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  state_reason?: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  user: GitHubUser;
  labels: GitHubLabel[];
  assignees: GitHubUser[];
  milestone: GitHubMilestone | null;
  comments: number;
  reactions?: GitHubReactions;
}

export interface GitHubComment {
  id: number;
  body: string;
  created_at: string;
  updated_at: string;
  user: GitHubUser;
  author_association?: string;
  reactions?: GitHubReactions;
}

// ---------------------------------------------------------------------------
// useIssueList
// ---------------------------------------------------------------------------

export function useIssueList(
  owner: string,
  repo: string,
  state: "open" | "closed" = "open",
  page: number = 1
) {
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/issues?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&state=${state}&page=${page}&per_page=25`,
          { credentials: "include" }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        if (!cancelled) {
          setIssues(data.items);
          setHasMore(data.hasMore);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load issues");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [owner, repo, state, page]);

  return { issues, loading, error, hasMore };
}

// ---------------------------------------------------------------------------
// useIssueDetail
// ---------------------------------------------------------------------------

export function useIssueDetail(owner: string, repo: string, number: number) {
  const [issue, setIssue] = useState<GitHubIssue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/github/issues/detail?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&number=${number}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const data = await res.json();
      setIssue(data.item);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load issue");
    } finally {
      setLoading(false);
    }
  }, [owner, repo, number]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { issue, loading, error, refetch };
}

// ---------------------------------------------------------------------------
// useIssueComments
// ---------------------------------------------------------------------------

export function useIssueComments(owner: string, repo: string, number: number) {
  const [comments, setComments] = useState<GitHubComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/github/issues/comments?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&number=${number}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const data = await res.json();
      setComments(data.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load comments");
    } finally {
      setLoading(false);
    }
  }, [owner, repo, number]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { comments, loading, error, refetch };
}

// ---------------------------------------------------------------------------
// useLabels
// ---------------------------------------------------------------------------

export function useLabels(owner: string, repo: string) {
  const [labels, setLabels] = useState<GitHubLabel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/github/labels?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
          { credentials: "include" }
        );
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setLabels(data.items);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [owner, repo]);

  return { labels, loading };
}

// ---------------------------------------------------------------------------
// useMilestones
// ---------------------------------------------------------------------------

export function useMilestones(owner: string, repo: string) {
  const [milestones, setMilestones] = useState<GitHubMilestone[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/github/milestones?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
          { credentials: "include" }
        );
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setMilestones(data.items);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [owner, repo]);

  return { milestones, loading };
}

// ---------------------------------------------------------------------------
// useCreateIssue
// ---------------------------------------------------------------------------

export function useCreateIssue() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createIssue = useCallback(
    async (params: {
      owner: string;
      repo: string;
      title: string;
      body?: string;
      labels?: string[];
      milestone?: number;
    }): Promise<GitHubIssue | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/github/issues/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(params),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        return data.item;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to create issue";
        setError(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { createIssue, loading, error };
}

// ---------------------------------------------------------------------------
// useCreateComment
// ---------------------------------------------------------------------------

export function useCreateComment() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createComment = useCallback(
    async (params: {
      owner: string;
      repo: string;
      number: number;
      body: string;
    }): Promise<GitHubComment | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/github/issues/comments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(params),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        return data.item;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to create comment";
        setError(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { createComment, loading, error };
}

// ---------------------------------------------------------------------------
// useUpdateIssue
// ---------------------------------------------------------------------------

export function useUpdateIssue() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateIssue = useCallback(
    async (params: {
      owner: string;
      repo: string;
      number: number;
      state?: string;
      state_reason?: string;
      title?: string;
      body?: string;
      labels?: string[];
      milestone?: number | null;
    }): Promise<GitHubIssue | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/github/issues/update", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(params),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        return data.item;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to update issue";
        setError(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { updateIssue, loading, error };
}
