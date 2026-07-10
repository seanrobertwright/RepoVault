"use client";

import { useMemo } from "react";
import {
  LAYOUT_SPACING,
  type Position,
  type Edge,
} from "@/lib/graph/layout";

/**
 * Renderer-side pure transform over the Phase 23 layout engine output.
 *
 * This hook lives under `src/components/graph/` (the renderer boundary — Pixi/React
 * are allowed here) and NEVER under `src/lib/graph/layout/` (the framework-free
 * engine). It adds ZERO layout logic: it only maps the engine's integer grid
 * coordinates to pixels using the imported `LAYOUT_SPACING` constants (never a
 * re-declared copy) and resolves edge endpoints by joining shas through a
 * positions map — `Edge` carries no row of its own.
 */

/** A commit dot's resolved pixel position (grid × LAYOUT_SPACING). */
export interface NodePixel {
  sha: string;
  x: number;
  y: number;
  laneIdx: number;
  row: number;
  /** Carried from Position so later plans filter unreachable rows without re-layout (D-08…D-10). */
  unreachable: boolean;
}

/** A parent→child edge with both endpoints resolved to pixels. */
export interface EdgePixel {
  childSha: string;
  parentSha: string;
  parentIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GraphLayout {
  nodes: NodePixel[];
  edges: EdgePixel[];
  worldWidth: number;
  worldHeight: number;
}

/** LayoutResult-shaped input (matches `loadGraphData`'s DTO and the engine's output). */
export interface GraphLayoutInput {
  positions: Position[];
  edges: Edge[];
  laneCount: number;
}

const { laneWidth, rowHeight, laneGutter } = LAYOUT_SPACING;

/** Integer lane column → pixel x. Leading gutter then one column per lane. */
function laneToX(laneIdx: number): number {
  return laneGutter + laneIdx * laneWidth;
}

/** Integer grid row → pixel y. */
function rowToY(row: number): number {
  return row * rowHeight;
}

/**
 * Pure, memoizable transform (exported for unit tests). Grid → pixel only —
 * consumes Phase 23 output and applies LAYOUT_SPACING; no packing logic here.
 */
export function computeGraphLayout(input: GraphLayoutInput): GraphLayout {
  const positionBySha = new Map<string, Position>();
  let maxRow = -1;

  const nodes: NodePixel[] = input.positions.map((p) => {
    positionBySha.set(p.sha, p);
    if (p.row > maxRow) maxRow = p.row;
    return {
      sha: p.sha,
      x: laneToX(p.laneIdx),
      y: rowToY(p.row),
      laneIdx: p.laneIdx,
      row: p.row,
      unreachable: p.unreachable,
    };
  });

  // Join each edge's child/parent shas through the positions map. An edge whose
  // endpoint was not laid out (boundary slice) is omitted, never thrown.
  const edges: EdgePixel[] = [];
  for (const e of input.edges) {
    const child = positionBySha.get(e.childSha);
    const parent = positionBySha.get(e.parentSha);
    if (!child || !parent) continue;
    edges.push({
      childSha: e.childSha,
      parentSha: e.parentSha,
      parentIndex: e.parentIndex,
      x1: laneToX(child.laneIdx),
      y1: rowToY(child.row),
      x2: laneToX(parent.laneIdx),
      y2: rowToY(parent.row),
    });
  }

  const rowCount = maxRow + 1;
  const worldWidth = laneGutter * 2 + input.laneCount * laneWidth;
  const worldHeight = rowCount * rowHeight;

  return { nodes, edges, worldWidth, worldHeight };
}

/**
 * React hook wrapper — memoizes the pure transform against the input reference so
 * the Pixi scene only rebuilds when the layout data actually changes.
 */
export function useGraphLayout(input: GraphLayoutInput): GraphLayout {
  return useMemo(() => computeGraphLayout(input), [input]);
}
