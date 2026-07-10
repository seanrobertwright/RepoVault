import { Graphics } from "pixi.js";
import { LAYOUT_SPACING, type Edge, type Position } from "@/lib/graph/layout";
import { laneColorFor } from "../theme-colors";
import {
  bezierControlPoints,
  defaultBranchDisplayLane,
  DASH_PATTERN,
  laneX,
  rowY,
  splitPolylineIntoDashes,
  type Point,
} from "./scene-math";

/** Ghost (unreachable) stroke alpha (D-09). */
const GHOST_ALPHA = 0.35;
/** Sample count for turning a ghost edge's bezier into a dashable polyline. */
const GHOST_BEZIER_SAMPLES = 16;

/** Sample a cubic bezier into `samples+1` points for dashing (Pixi has no dash). */
function sampleCubicBezier(
  cx: number,
  cy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  px: number,
  py: number,
  samples: number
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const mt = 1 - t;
    const a = mt * mt * mt;
    const b = 3 * mt * mt * t;
    const c = 3 * mt * t * t;
    const d = t * t * t;
    pts.push({
      x: a * cx + b * c1x + c * c2x + d * px,
      y: a * cy + b * c1y + c * c2y + d * py,
    });
  }
  return pts;
}

/**
 * Curved bezier merge/parent strokes (GRAPH-03) + dashed unreachable ghosting (D-09).
 *
 * `Edge` carries no row of its own, so each endpoint is resolved by joining
 * `childSha`/`parentSha` through the positions map (confirms A4). All edges live
 * in ONE `Graphics` object: re-theming or re-laying is a single `clear()` +
 * re-stroke (rare — theme switch / data change), never a per-frame redraw
 * (RESEARCH Pitfall 3). The stroke color is the PARENT lane color
 * (`--chart-{(toLane%5)+1}`, UI-SPEC) after the GRAPH-08 display swap.
 *
 * When `showUnreachable` is false (default), unreachable endpoints are skipped —
 * ghost commits stay hidden (D-08). When true, an edge touching an unreachable
 * commit is drawn DASHED (`splitPolylineIntoDashes` over the sampled bezier,
 * Pixi v8 has no native dash) at alpha 0.35 (D-09) so the 24-05 toolbar toggle
 * can reveal rewritten history.
 */
export function renderEdges(
  g: Graphics,
  edges: Edge[],
  positionsBySha: Map<string, Position>,
  defaultLane: number,
  laneColors: number[],
  showUnreachable = false
): void {
  g.clear();
  for (const edge of edges) {
    const child = positionsBySha.get(edge.childSha);
    const parent = positionsBySha.get(edge.parentSha);
    if (!child || !parent) continue; // boundary-slice endpoint — omit, never throw

    const ghost = child.unreachable || parent.unreachable;
    if (ghost && !showUnreachable) continue; // ghosts hidden by default (D-08)

    const childLane = defaultBranchDisplayLane(child.laneIdx, defaultLane);
    const parentLane = defaultBranchDisplayLane(parent.laneIdx, defaultLane);
    const cx = laneX(childLane);
    const cy = rowY(child.row);
    const px = laneX(parentLane);
    const py = rowY(parent.row);
    const { c1x, c1y, c2x, c2y } = bezierControlPoints(cx, cy, px, py);
    const color = laneColorFor(parentLane, laneColors);

    if (ghost) {
      // Dashed ghost stroke: sample the curve, then stroke each dash segment.
      const pts = sampleCubicBezier(cx, cy, c1x, c1y, c2x, c2y, px, py, GHOST_BEZIER_SAMPLES);
      for (const dseg of splitPolylineIntoDashes(pts, DASH_PATTERN)) {
        g.moveTo(dseg.x1, dseg.y1)
          .lineTo(dseg.x2, dseg.y2)
          .stroke({ width: LAYOUT_SPACING.edgeStrokeWidth, color, alpha: GHOST_ALPHA });
      }
      continue;
    }

    g.moveTo(cx, cy)
      .bezierCurveTo(c1x, c1y, c2x, c2y, px, py)
      .stroke({
        width: LAYOUT_SPACING.edgeStrokeWidth,
        color,
        alpha: 1,
      });
  }
}
