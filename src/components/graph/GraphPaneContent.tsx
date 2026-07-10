"use client";

import { useState } from "react";
import { Loader2, Network } from "lucide-react";
import { useGraphData } from "@/hooks/use-graph-data";
import RowGraphPanel from "./row-graph/RowGraphPanel";

/**
 * Inline graph surface for the slide-in repo viewer (GitHubViewerPane).
 *
 * Renders the SAME `RowGraphPanel` the standalone `/{owner}/{repo}/graph` route
 * uses, but fetches the `GraphDataDTO` client-side (via {@link useGraphData}) so
 * the graph appears as a tab WITHIN the pane — keeping the dashboard side-nav and
 * the slide-in chrome — instead of navigating to its own chrome-less page.
 */
export function GraphPaneContent({
  owner,
  name,
}: {
  owner: string;
  name: string;
}) {
  const { data, isLoading, isError, error } = useGraphData(owner, name);

  // Selection lives in LOCAL state here (not the URL): the pane renders on the
  // dashboard route, whose own URL-sync would otherwise strip a `?c=` param and
  // close the drawer. Row shas come straight from rendered rows, so no validation
  // round-trip is needed. Resets whenever a different repo's graph mounts.
  const [activeSha, setActiveSha] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex h-[400px] flex-col items-center justify-center gap-2 text-center">
        <Network className="h-6 w-6 text-foreground-muted" />
        <p className="text-sm text-foreground-muted">
          {error instanceof Error ? error.message : "Couldn’t load the graph."}
        </p>
      </div>
    );
  }

  return (
    <RowGraphPanel
      data={data}
      owner={owner}
      repo={name}
      activeSha={activeSha}
      onSelectCommit={setActiveSha}
      onCloseCommit={() => setActiveSha(null)}
    />
  );
}
