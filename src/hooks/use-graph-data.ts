"use client";
import { useQuery } from "@tanstack/react-query";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

/**
 * Client fetch of the ownership-scoped `GraphDataDTO` so the graph can render
 * inline in the slide-in viewer. Mirrors `useCommitDetail`'s conventions (same
 * query idiom, credentials, error shape). The endpoint runs the userId-scoped
 * gate + the 24-09 lazy layout backfill server-side.
 */
export function useGraphData(owner: string, name: string, enabled = true) {
  return useQuery<GraphDataDTO>({
    queryKey: ["graph-data", owner, name],
    queryFn: async () => {
      const res = await fetch(
        `/api/sync/repo/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/graph`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      return res.json();
    },
    enabled,
    staleTime: 60 * 1000,
  });
}
