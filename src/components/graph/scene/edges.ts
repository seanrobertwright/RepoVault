import { Graphics } from "pixi.js";
import { LAYOUT_SPACING, type Edge, type Position } from "@/lib/graph/layout";
import { laneColorFor } from "../theme-colors";
import {
  bezierControlPoints,
  defaultBranchDisplayLane,
  laneX,
  rowY,
} from "./scene-math";

/**
 * Curved bezier merge/parent strokes (GRAPH-03).
 *
 * `Edge` carries no row of its own, so each endpoint is resolved by joining
 * `childSha`/`parentSha` through the positions map (confirms A4). All edges live
 * in ONE `Graphics` object: re-theming or re-laying is a single `clear()` +
 * re-stroke (rare — theme switch / data change), never a per-frame redraw
 * (RESEARCH Pitfall 3). The stroke color is the PARENT lane color
 * (`--chart-{(toLane%5)+1}`, UI-SPEC) after the GRAPH-08 display swap.
 *
 * Unreachable endpoints are skipped: ghost commits are hidden by default in
 * 24-03 (the reveal toggle is 24-04), matching the dot cull's unreachable filter.
 */
export function renderEdges(
  g: Graphics,
  edges: Edge[],
  positionsBySha: Map<string, Position>,
  defaultLane: number,
  laneColors: number[]
): void {
  g.clear();
  for (const edge of edges) {
    const child = positionsBySha.get(edge.childSha);
    const parent = positionsBySha.get(edge.parentSha);
    if (!child || !parent) continue; // boundary-slice endpoint — omit, never throw
    if (child.unreachable || parent.unreachable) continue; // ghosts hidden (D-08/D-09)

    const childLane = defaultBranchDisplayLane(child.laneIdx, defaultLane);
    const parentLane = defaultBranchDisplayLane(parent.laneIdx, defaultLane);
    const cx = laneX(childLane);
    const cy = rowY(child.row);
    const px = laneX(parentLane);
    const py = rowY(parent.row);
    const { c1x, c1y, c2x, c2y } = bezierControlPoints(cx, cy, px, py);

    g.moveTo(cx, cy)
      .bezierCurveTo(c1x, c1y, c2x, c2y, px, py)
      .stroke({
        width: LAYOUT_SPACING.edgeStrokeWidth,
        color: laneColorFor(parentLane, laneColors),
        alpha: 1,
      });
  }
}
