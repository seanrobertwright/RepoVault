"use client";

import { useEffect } from "react";
import {
  computeVisibleRowWindow,
  selectVisibleIndices,
} from "./scene/scene-math";

/**
 * Viewport culling + object pooling for the GitGowen canvas (GRAPH-05).
 *
 * `@tanstack/react-virtual` cannot virtualize inside a WebGL canvas, so the row
 * window is hand-rolled: on every pan/zoom we recompute the visible row slice
 * (`scene-math`), release the display objects that left the window back to a pool
 * and acquire the ones that entered — never recreating objects per frame
 * (RESEARCH Pitfall 3, no `Graphics.clear()` storm). A hard `MAX_LIVE` cap bounds
 * the live object count regardless of total commits (D-05).
 *
 * The pooling loop itself is not jsdom-testable (needs pixi-viewport events), so
 * the tested seams are the pure `reconcileVisible` + `attachViewportCull` driven
 * by a fake viewport and a fake counter pool. `useViewportCull` is the thin React
 * wrapper for callers that hold the viewport in state.
 */

/** Hard cap on simultaneously-live display objects (D-05 / GRAPH-05). */
export const MAX_LIVE = 500;

/** The minimal display-object pool the cull loop drives (index → object). */
export interface CullPool {
  /** Show the object bound to `index`, acquiring from the free list if needed. */
  acquire(index: number): void;
  /** Hide the object bound to `index` and return it to the free list. */
  release(index: number): void;
  /** Current count of live (acquired) objects. */
  liveCount(): number;
}

/** Structural slice of a `pixi-viewport` Viewport the cull loop reads. */
export interface CullViewport {
  readonly top: number;
  readonly bottom: number;
  on(event: string, fn: () => void): unknown;
  off(event: string, fn: () => void): unknown;
}

/** Positions the cull operates over — only `row` is needed for the window. */
export interface CullRow {
  row: number;
}

export interface CullOptions {
  pool: CullPool;
  rowHeight: number;
  overscan: number;
  /** Override the default `MAX_LIVE` cap (tests / tuning). */
  maxLive?: number;
}

/**
 * Pure reconcile step (GRAPH-05 core, jsdom-testable). Given the visible index
 * set for the current window, release indices that left, acquire indices that
 * entered, and clamp the target to `maxLive`. Returns the new live set.
 */
export function reconcileVisible(
  visibleIndices: number[],
  prevLive: Set<number>,
  pool: CullPool,
  maxLive = MAX_LIVE
): Set<number> {
  const capped =
    visibleIndices.length > maxLive ? visibleIndices.slice(0, maxLive) : visibleIndices;
  const target = new Set(capped);
  for (const idx of prevLive) {
    if (!target.has(idx)) pool.release(idx);
  }
  for (const idx of target) {
    if (!prevLive.has(idx)) pool.acquire(idx);
  }
  return target;
}

/**
 * Subscribe the cull loop to a viewport's `moved`/`zoomed` events (the seam
 * 24-01 established) and run an initial cull immediately. Returns a detach fn
 * that unsubscribes and releases every remaining live object.
 */
export function attachViewportCull(
  viewport: CullViewport,
  positions: CullRow[],
  opts: CullOptions
): () => void {
  const maxLive = opts.maxLive ?? MAX_LIVE;
  const rowCount = positions.reduce((m, p) => Math.max(m, p.row + 1), 0);
  let live = new Set<number>();

  const recull = () => {
    const win = computeVisibleRowWindow(
      viewport.top,
      viewport.bottom,
      opts.rowHeight,
      opts.overscan,
      rowCount
    );
    const visible = selectVisibleIndices(positions, win);
    live = reconcileVisible(visible, live, opts.pool, maxLive);
  };

  recull();
  viewport.on("moved", recull);
  viewport.on("zoomed", recull);

  return () => {
    viewport.off("moved", recull);
    viewport.off("zoomed", recull);
    for (const idx of live) opts.pool.release(idx);
    live = new Set();
  };
}

/**
 * React wrapper: wire the cull loop to the viewport once it exists, tearing down
 * on unmount or when the viewport / layout changes. All logic lives in the pure
 * `attachViewportCull` above.
 */
export function useViewportCull(
  viewport: CullViewport | null,
  positions: CullRow[],
  opts: CullOptions
): void {
  useEffect(() => {
    if (!viewport) return;
    return attachViewportCull(viewport, positions, opts);
    // pool/rowHeight/overscan identity drives re-subscription; opts is spread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport, positions, opts.pool, opts.rowHeight, opts.overscan, opts.maxLive]);
}
