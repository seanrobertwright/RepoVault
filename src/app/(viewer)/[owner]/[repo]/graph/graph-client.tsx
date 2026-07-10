"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { useCommitUrlState } from "@/components/graph/use-commit-url-state";
import type { GraphDataDTO } from "./graph-data";

/**
 * SSR-false client-island boundary (D-15). The 24-11 row-graph reads the browser
 * theme (`readLaneColors` via `getComputedStyle`) and live relative times at
 * render, so the panel is loaded via `dynamic({ ssr: false })` — the same island
 * shape the retired Pixi `CommitGraphPanel` used (which stays as compilable dead
 * code until its 24-13 retirement). A minimal centered spinner is the fallback.
 */
const RowGraphPanel = dynamic(
  () => import("@/components/graph/row-graph/RowGraphPanel"),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[600px] rounded-lg border border-border bg-[var(--background-card)]">
        <Loader2 className="w-5 h-5 text-primary animate-spin" />
      </div>
    ),
  }
);

export default function GraphClient({
  data,
  owner,
  repo,
}: {
  data: GraphDataDTO;
  owner: string;
  repo: string;
}) {
  // On the standalone route the URL belongs to the graph, so selection is the
  // validated `?c={sha}` deep-link state (DRAWER-06). The inline pane instead
  // passes local state (it doesn't own the dashboard URL).
  const { activeSha, openCommit, closeCommit } = useCommitUrlState(data.positions);
  return (
    <RowGraphPanel
      data={data}
      owner={owner}
      repo={repo}
      activeSha={activeSha}
      onSelectCommit={openCommit}
      onCloseCommit={closeCommit}
    />
  );
}
