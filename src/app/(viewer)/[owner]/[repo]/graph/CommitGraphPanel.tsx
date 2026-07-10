"use client";

import { useRef } from "react";
import { Network } from "lucide-react";
import { useGraphLayout } from "@/components/graph/use-graph-layout";
import type { GraphDataDTO } from "./graph-data";

/**
 * Contained canvas shell for the commit graph (D-03). The Pixi Application is
 * attached to `canvasHostRef` in Task 3 (`usePixiApp`); this component owns the
 * card chrome, the host div, and the derived layout (`useGraphLayout`). It draws
 * NO scene primitives — dots/edges/chips land in later plans.
 */
export default function CommitGraphPanel({
  data,
  owner,
  repo,
}: {
  data: GraphDataDTO;
  owner: string;
  repo: string;
}) {
  const canvasHostRef = useRef<HTMLDivElement>(null);

  // Derived pixel positions / edge endpoints / world dimensions for the Task 3
  // Pixi mount. Held here so the viewport can size its world to the layout.
  const layout = useGraphLayout(data);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <Network className="w-5 h-5 text-neon-cyan" />
          Graph
        </h1>
        <span className="text-sm text-foreground-muted">
          {layout.nodes.length} commit{layout.nodes.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Contained card (not full-bleed, D-03). backgroundAlpha:0 on the Pixi
          canvas (Task 3) lets this card chrome show through. */}
      <div className="rounded-lg border border-border bg-[var(--background-card)] overflow-hidden">
        <div
          ref={canvasHostRef}
          data-testid="graph-viewport"
          data-owner={owner}
          data-repo={repo}
          className="relative h-[600px] w-full"
        />
      </div>
    </div>
  );
}
