"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Network } from "lucide-react";
import { Application, Graphics, Sprite } from "pixi.js";
import { Viewport } from "pixi-viewport";
import { useGraphLayout } from "@/components/graph/use-graph-layout";
import { usePixiApp } from "@/components/graph/use-pixi-app";
import { useTheme } from "@/components/providers/theme-provider";
import { readLaneColors } from "@/components/graph/theme-colors";
import { createDotPool, placeDot, type DotPool } from "@/components/graph/scene/dots";
import { renderEdges } from "@/components/graph/scene/edges";
import {
  attachViewportCull,
  type CullPool,
} from "@/components/graph/use-viewport-cull";
import { LAYOUT_SPACING, type Position } from "@/lib/graph/layout";
import type { GraphDataDTO } from "./graph-data";

/**
 * GitGowen commit graph scene (GRAPH-03/05/08/11).
 *
 * On top of the 24-01 leak-free Pixi stage + pixi-viewport, this renders:
 *  - lane-colored pooled dots + curved bezier merge strokes (GRAPH-03),
 *  - virtualized to ≤500 live objects via `attachViewportCull` (GRAPH-05),
 *  - with the default branch swapped to the leftmost lane (GRAPH-08),
 *  - and an in-place theme re-tint (`readLaneColors` → `.tint`) that NEVER
 *    destroys or remounts the Pixi Application (GRAPH-11 / D-12).
 *
 * The viewport is created in `usePixiApp`'s `onReady` and stored in state; the
 * scene + cull are built in an effect keyed on the viewport + layout so the Pixi
 * mount effect is never re-run (no WebGL context churn).
 */
const OVERSCAN_ROWS = 20;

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
  const { theme } = useTheme();

  // Derived pixel world dimensions sized to the Phase 23 layout.
  const layout = useGraphLayout(data);
  const { worldWidth, worldHeight } = layout;

  const [viewport, setViewport] = useState<Viewport | null>(null);

  // Default-branch head sha → its raw lane, which the display swap maps to lane 0
  // (GRAPH-08). Falls back to lane 0 (identity swap) when no default is marked.
  const defaultLane = useMemo(() => {
    const sha = data.defaultBranchHeadSha;
    if (!sha) return 0;
    const p = data.positions.find((q) => q.sha === sha);
    return p ? p.laneIdx : 0;
  }, [data.defaultBranchHeadSha, data.positions]);

  // Reachable positions only — ghost (unreachable) commits are hidden by default
  // in 24-03 (D-08/D-09); the reveal toggle arrives in 24-04. The cull/pool loop
  // operates over this filtered array so its indices are stable.
  const renderable = useMemo(
    () => data.positions.filter((p) => !p.unreachable),
    [data.positions]
  );

  // sha → Position for edge endpoint joins (Edge carries no row of its own).
  const positionsBySha = useMemo(() => {
    const m = new Map<string, Position>();
    for (const p of data.positions) m.set(p.sha, p);
    return m;
  }, [data.positions]);

  // Live-scene handles read by the theme re-tint effect (in-place, no remount).
  const appRefHolder = useRef<Application | null>(null);
  const dotPoolRef = useRef<DotPool | null>(null);
  const edgesGfxRef = useRef<Graphics | null>(null);
  const liveDotsRef = useRef<Map<number, Sprite>>(new Map());
  const laneColorsRef = useRef<number[]>([]);

  const handleReady = useCallback(
    (app: Application) => {
      appRefHolder.current = app;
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

      setViewport(viewport);
    },
    [worldWidth, worldHeight]
  );

  usePixiApp(canvasHostRef, handleReady);

  // Build the scene (edges under dots) + wire the cull loop. Rebuilds only when
  // the viewport instance or the layout data changes — never re-runs the mount.
  useEffect(() => {
    const app = appRefHolder.current;
    if (!viewport || !app) return;

    const laneColors = readLaneColors();
    laneColorsRef.current = laneColors;

    // Edges: one Graphics object under the dots.
    const edgesGfx = new Graphics();
    viewport.addChild(edgesGfx);
    renderEdges(edgesGfx, data.edges, positionsBySha, defaultLane, laneColors);
    edgesGfxRef.current = edgesGfx;

    // Dots: pooled sprites acquired/released by the row-window cull (GRAPH-05).
    const pool = createDotPool(app, { radius: LAYOUT_SPACING.nodeRadius });
    viewport.addChild(pool.container);
    dotPoolRef.current = pool;

    const liveDots = liveDotsRef.current;
    liveDots.clear();

    const cullPool: CullPool = {
      acquire(index) {
        let sprite = liveDots.get(index);
        if (!sprite) {
          sprite = pool.acquire();
          liveDots.set(index, sprite);
        }
        placeDot(sprite, renderable[index], defaultLane, laneColorsRef.current);
      },
      release(index) {
        const sprite = liveDots.get(index);
        if (sprite) {
          pool.release(sprite);
          liveDots.delete(index);
        }
      },
      liveCount: () => liveDots.size,
    };

    const detachCull = attachViewportCull(viewport, renderable, {
      pool: cullPool,
      rowHeight: LAYOUT_SPACING.rowHeight,
      overscan: OVERSCAN_ROWS,
    });

    return () => {
      detachCull();
      liveDots.clear();
      try {
        edgesGfx.destroy();
      } catch {
        /* already torn down by the app.destroy in usePixiApp */
      }
      try {
        pool.destroy();
      } catch {
        /* already torn down by the app.destroy in usePixiApp */
      }
      edgesGfxRef.current = null;
      dotPoolRef.current = null;
    };
  }, [viewport, data.edges, renderable, positionsBySha, defaultLane]);

  // In-place theme re-tint (GRAPH-11 / D-12): re-read the CSS lane colors and
  // reassign `.tint` on the live dots + re-stroke the edges. NO app.destroy, NO
  // remount — the mount effect above does not depend on `theme`.
  useEffect(() => {
    if (!viewport) return;
    const laneColors = readLaneColors();
    laneColorsRef.current = laneColors;
    for (const [index, sprite] of liveDotsRef.current) {
      placeDot(sprite, renderable[index], defaultLane, laneColors);
    }
    if (edgesGfxRef.current) {
      renderEdges(edgesGfxRef.current, data.edges, positionsBySha, defaultLane, laneColors);
    }
  }, [theme, viewport, renderable, data.edges, positionsBySha, defaultLane]);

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
