"use client";

import { useCallback, useRef } from "react";
import { Network } from "lucide-react";
import { Application } from "pixi.js";
import { Viewport } from "pixi-viewport";
import { useGraphLayout } from "@/components/graph/use-graph-layout";
import { usePixiApp } from "@/components/graph/use-pixi-app";
import type { GraphDataDTO } from "./graph-data";

/**
 * Contained canvas shell for the commit graph (D-03).
 *
 * Owns the card chrome, the canvas host div, the derived layout
 * (`useGraphLayout`), and the leak-free Pixi lifecycle (`usePixiApp`). When the
 * app is ready it mounts a `pixi-viewport` for pan/zoom (GRAPH-04). It draws NO
 * scene primitives — dots/edges/chips land in later plans. The empty,
 * pan/zoomable, leak-free stage is this plan's deliverable.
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

  // Derived pixel world dimensions sized to the Phase 23 layout.
  const layout = useGraphLayout(data);
  const { worldWidth, worldHeight } = layout;

  // Built once when the Pixi app is ready. Reads worldWidth/worldHeight; its
  // identity changing never re-runs the mount effect (usePixiApp reads onReady
  // through a ref), so the WebGL context is never churned (GRAPH-13).
  const handleReady = useCallback(
    (app: Application) => {
      const viewport = new Viewport({
        screenWidth: app.screen.width,
        screenHeight: app.screen.height,
        worldWidth,
        worldHeight,
        events: app.renderer.events, // v8: pass the renderer EventSystem
      });
      app.stage.addChild(viewport);
      // GRAPH-04 pan/zoom with the D-17 clamp contract (0.05–4).
      viewport
        .drag()
        .pinch()
        .wheel()
        .decelerate()
        .clampZoom({ minScale: 0.05, maxScale: 4 });

      // e2e hooks: expose the live scale/center on the host so the leak/pan/zoom
      // gate can assert changes without reaching into WebGL internals.
      const host = canvasHostRef.current;
      const writeScale = () =>
        host?.setAttribute("data-graph-scale", String(viewport.scale.x));
      const writeCenter = () =>
        host?.setAttribute(
          "data-graph-center",
          `${viewport.center.x.toFixed(2)},${viewport.center.y.toFixed(2)}`
        );
      viewport.on("zoomed", writeScale);
      viewport.on("moved", writeCenter);
      writeScale();
      writeCenter();
    },
    [worldWidth, worldHeight]
  );

  usePixiApp(canvasHostRef, handleReady);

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
          canvas lets this card chrome show through. */}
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
