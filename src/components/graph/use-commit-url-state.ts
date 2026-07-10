"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Position } from "@/lib/graph/layout";
import { resolveCommitSha } from "./commit-sha";

/**
 * `?c={sha}` deep-link URL state (DRAWER-06).
 *
 * Uses the in-repo project standard — `useSearchParams` + `useRouter` +
 * `usePathname` from `next/navigation` with `router.replace(..., { scroll:false })`
 * (as in `search-client.tsx`) — NOT `nuqs` (which is in package.json but has no
 * mounted `<NuqsAdapter>`; see PATTERNS.md Correction 1).
 *
 * Security: the raw `c` value is passed ONLY to `resolveCommitSha` (the pure
 * validate/resolve gate). `activeSha` is therefore always either a full sha
 * already present in the user-scoped `positions` set or `null` — the raw param
 * never reaches `useCommitDetail`, the router, or any fetch. `openCommit` writes
 * a sha the caller took from `pos.sha` (a rendered dot), never from user input.
 */
export function useCommitUrlState(positions: Position[]): {
  activeSha: string | null;
  openCommit: (sha: string) => void;
  closeCommit: () => void;
} {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const rawC = searchParams.get("c");

  // Resolve the raw param against the loaded positions. Positions are
  // lock-and-append (D-06), so their identity is a stable memo key.
  const activeSha = useMemo(
    () => resolveCommitSha(rawC, positions),
    [rawC, positions]
  );

  const openCommit = useCallback(
    (sha: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("c", sha);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [searchParams, router, pathname]
  );

  const closeCommit = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("c");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, router, pathname]);

  return { activeSha, openCommit, closeCommit };
}
