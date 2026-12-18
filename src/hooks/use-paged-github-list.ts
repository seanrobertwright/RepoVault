import { useEffect, useState } from "react";
import type { CommitList, IssueList } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

interface PagedList<T> {
  url: string;
  page: number;
  items: T[];
  hasMore: boolean;
  status: "loading" | "ready" | "failed";
}

/**
 * A page of one of GitHub's lists. The commits and pull requests say how much of the
 * rate limit is left; the issues don't.
 */
type PagedAnswer = IssueList & Partial<Pick<CommitList, "rateLimitRemaining" | "rateLimitReset">>;

function firstPageOf<T>(url: string): PagedList<T> {
  return { url, page: 1, items: [], hasMore: false, status: "loading" };
}

/**
 * Reads a GitHub list endpoint one page at a time. `url` names the list, with its filters
 * in the query string; a different `url` starts again at the first page. An answer for a
 * list or page that is no longer wanted is ignored.
 */
export function usePagedGitHubList<T>(
  url: string,
  onRateLimitUpdate?: (remaining: number, reset: number) => void,
) {
  const [list, setList] = useState(() => firstPageOf<T>(url));
  if (list.url !== url) setList(firstPageOf<T>(url));
  const { page } = list;

  useEffect(() => {
    let cancelled = false;
    async function loadPage() {
      try {
        const res = await fetch(`${url}&page=${page}&per_page=25`, { credentials: "include" });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        const data: PagedAnswer = await res.json();
        if (cancelled) return;
        setList((prev) => ({
          ...prev,
          items: [...prev.items, ...fromGitHub<T[]>(data.items)],
          hasMore: data.hasMore,
          status: "ready",
        }));
        if (data.rateLimitRemaining !== undefined && data.rateLimitReset !== undefined) {
          onRateLimitUpdate?.(data.rateLimitRemaining, data.rateLimitReset);
        }
      } catch {
        if (!cancelled) setList((prev) => ({ ...prev, status: "failed" }));
      }
    }
    loadPage();
    return () => {
      cancelled = true;
    };
  }, [url, page]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    items: list.items,
    hasMore: list.hasMore,
    loading: list.status === "loading" && page === 1,
    loadingMore: list.status === "loading" && page > 1,
    failed: list.status === "failed",
    loadMore: () => setList((prev) => ({ ...prev, page: prev.page + 1, status: "loading" })),
  };
}
