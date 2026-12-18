import { useEffect, useState } from "react";
import type { CommitList } from "@/generated/api-types";

interface PagedList<T> {
  url: string;
  page: number;
  items: T[];
  hasMore: boolean;
  status: "loading" | "ready" | "failed";
}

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
        // Every paged list of GitHub's answers as the commits do.
        const data: Omit<CommitList, "items"> & { items: T[] } = await res.json();
        if (cancelled) return;
        setList((prev) => ({
          ...prev,
          items: [...prev.items, ...data.items],
          hasMore: data.hasMore,
          status: "ready",
        }));
        onRateLimitUpdate?.(data.rateLimitRemaining, data.rateLimitReset);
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
