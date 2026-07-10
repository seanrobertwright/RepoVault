/**
 * Pure, Pixi-free scene geometry for the GitGowen canvas.
 *
 * Everything here is framework-free math so the GRAPH-05 virtualization cap and
 * the GRAPH-08 default-lane swap can be unit-tested without WebGL (RESEARCH
 * Pitfall 5). No `pixi.js` import ever belongs in this file. Task 2 adds the
 * visible-row-window helpers; Task 3 extends it with lane/row pixel mapping,
 * the default-branch display swap, and bezier control points.
 */

import { LAYOUT_SPACING } from "@/lib/graph/layout";

/** Inclusive range of grid rows to render, `firstRow..lastRow`. */
export interface RowWindow {
  firstRow: number;
  lastRow: number;
}

/**
 * Compute the inclusive row window visible in the world rect `top..bottom`,
 * padded by `overscan` rows on each side and clamped to `[0, rowCount-1]`.
 * Returns an empty window (`lastRow < firstRow`) when `rowCount <= 0`.
 *
 * This is the core of GRAPH-05: the window size is a function of the (fixed)
 * viewport height, NOT the total commit count, so the selected slice — and thus
 * the live Pixi object count — stays bounded no matter how large the repo is.
 */
export function computeVisibleRowWindow(
  top: number,
  bottom: number,
  rowHeight: number,
  overscan: number,
  rowCount: number
): RowWindow {
  if (rowCount <= 0) return { firstRow: 0, lastRow: -1 };
  const firstRow = Math.max(0, Math.floor(top / rowHeight) - overscan);
  const lastRow = Math.min(rowCount - 1, Math.floor(bottom / rowHeight) + overscan);
  return { firstRow, lastRow };
}

/**
 * Return the indices of `positions` whose `row` falls inside `win`
 * (inclusive). Indices are stable offsets into the caller's array so a pool can
 * bind index → display object.
 */
export function selectVisibleIndices(
  positions: { row: number }[],
  win: RowWindow
): number[] {
  const out: number[] = [];
  for (let i = 0; i < positions.length; i++) {
    const r = positions[i].row;
    if (r >= win.firstRow && r <= win.lastRow) out.push(i);
  }
  return out;
}

/** Integer lane column → pixel x: leading gutter then one column per lane. */
export function laneX(laneIdx: number, spacing = LAYOUT_SPACING): number {
  return spacing.laneGutter + laneIdx * spacing.laneWidth;
}

/** Integer grid row → pixel y. */
export function rowY(row: number, spacing = LAYOUT_SPACING): number {
  return row * spacing.rowHeight;
}

/** The two control points of a merge stroke's cubic bezier. */
export interface BezierControls {
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
}

/**
 * Control points for a child→parent merge stroke: both sit on the vertical
 * midline between the two endpoints (c1 under the child x, c2 under the parent
 * x), giving the characteristic GitGowen S-curve (RESEARCH curved-stroke example).
 */
export function bezierControlPoints(
  cx: number,
  cy: number,
  px: number,
  py: number
): BezierControls {
  const midY = (cy + py) / 2;
  return { c1x: cx, c1y: midY, c2x: px, c2y: midY };
}

/**
 * Map a raw layout lane to its DISPLAY lane so the default branch renders in the
 * leftmost column (GRAPH-08). Phase 23 does NOT pin the default branch to lane 0,
 * so the renderer swaps lane 0 ↔ `defaultLane`. This is a bijection — no two
 * commits ever collide — and is an identity when the default is already lane 0.
 */
export function defaultBranchDisplayLane(
  laneIdx: number,
  defaultLane: number
): number {
  if (defaultLane === 0) return laneIdx;
  if (laneIdx === defaultLane) return 0;
  if (laneIdx === 0) return defaultLane;
  return laneIdx;
}
