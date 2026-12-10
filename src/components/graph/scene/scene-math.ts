/**
 * Pure, Pixi-free scene geometry for the GitGowen canvas.
 *
 * Everything here is framework-free math so the GRAPH-05 virtualization cap and
 * the GRAPH-08 default-lane swap can be unit-tested without WebGL (RESEARCH
 * Pitfall 5). No `pixi.js` import ever belongs in this file. Task 2 adds the
 * visible-row-window helpers; Task 3 extends it with lane/row pixel mapping,
 * the default-branch display swap, and bezier control points.
 */

import { LAYOUT_SPACING } from "@/lib/graph/layout/spacing";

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

/**
 * Sanitize an untrusted branch/tag/ref name before it is drawn as a canvas
 * label (threat model T-24-04-02). Branch and tag names are third-party GitHub
 * text; even though they are rendered ONLY via Pixi `Text` (no HTML/DOM sink),
 * this is the defense-in-depth guard that:
 *   - coerces any non-string input to `""` (never throws),
 *   - trims surrounding whitespace,
 *   - strips C0/C1 control characters (incl. newline/tab) so a crafted ref name
 *     cannot inject control glyphs / bidi tricks into the label, and
 *   - caps the visible length to `maxLen` (ellipsis included) so a pathological
 *     ref name cannot blow out chip geometry.
 */
export function sanitizeChipLabel(text: string, maxLen = 40): string {
  if (typeof text !== "string") return "";
  // Strip C0 (U+0000-U+001F), DEL (U+007F) and C1 (U+0080-U+009F) control
  // characters (incl. newline/tab) by code point, then trim. Filtering by
  // char code avoids embedding literal control bytes in a source regex.
  let cleaned = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
    if (!isControl) cleaned += ch;
  }
  const stripped = cleaned.trim();
  if (maxLen <= 0) return "";
  if (stripped.length <= maxLen) return stripped;
  // Reserve one code unit for the single-character ellipsis so the result is
  // never longer than maxLen.
  return stripped.slice(0, Math.max(0, maxLen - 1)) + "…";
}

/** A dash/gap length pair, in pixels, for a dashed stroke. */
export interface DashPattern {
  dash: number;
  gap: number;
}

/** The D-09 ghost-stroke dash contract: 4px dash, 3px gap. */
export const DASH_PATTERN: DashPattern = { dash: 4, gap: 3 };

/** A 2D point in world/local pixel space. */
export interface Point {
  x: number;
  y: number;
}

/** One dash: a straight segment to be stroked as part of a dashed polyline. */
export interface DashSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Split a polyline into dash segments (Pixi v8 has no native dashed stroke —
 * RESEARCH curved-stroke example). Walks the polyline at constant speed,
 * alternating `pattern.dash` "on" runs with `pattern.gap` "off" runs, carrying
 * the dash phase CONTINUOUSLY across vertices so a sampled bezier (Task 3
 * unreachable edges) or a chip border dashes evenly around corners. Returns the
 * "on" segments only; the caller strokes each one.
 */
export function splitPolylineIntoDashes(
  points: Point[],
  pattern: DashPattern
): DashSegment[] {
  const out: DashSegment[] = [];
  if (points.length < 2) return out;
  const dash = Math.max(0, pattern.dash);
  const gap = Math.max(0, pattern.gap);
  const period = dash + gap;
  if (dash <= 0 || period <= 0) return out;

  let phase = 0; // distance into the current [0,period) cycle; [0,dash) is "on".
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i].x;
    const ay = points[i].y;
    const bx = points[i + 1].x;
    const by = points[i + 1].y;
    const segLen = Math.hypot(bx - ax, by - ay);
    if (segLen === 0) continue;
    const ux = (bx - ax) / segLen;
    const uy = (by - ay) / segLen;

    let cursor = 0;
    while (cursor < segLen) {
      const inDash = phase < dash;
      const phaseRemaining = inDash ? dash - phase : period - phase;
      const step = Math.min(phaseRemaining, segLen - cursor);
      if (inDash) {
        out.push({
          x1: ax + ux * cursor,
          y1: ay + uy * cursor,
          x2: ax + ux * (cursor + step),
          y2: ay + uy * (cursor + step),
        });
      }
      cursor += step;
      phase = (phase + step) % period;
    }
  }
  return out;
}

/** Per-tier opacities for the semantic-zoom bands (D-17). 0 = hidden. */
export interface PrimitiveOpacities {
  dots: number;
  strokes: number;
  chips: number;
  avatars: number;
  badges: number;
}

/** Clamped linear ramp: 0 at/below `lo`, 1 at/above `hi`, linear between. */
function ramp(value: number, lo: number, hi: number): number {
  if (value <= lo) return 0;
  if (value >= hi) return 1;
  return (value - lo) / (hi - lo);
}

/**
 * Map a viewport zoom `scale` to per-tier decoration opacities (D-17) — the
 * primary GRAPH-14 ≤500-object lever. Dots + strokes ALWAYS draw so the shape of
 * history stays legible. Above ~0.6 everything is full detail; as you zoom out,
 * avatars + badges fade first (ramp over ~[0.55, 0.60]), then all chips fade
 * (ramp over ~[0.30, 0.35]), dropping live objects back toward dots + strokes
 * only. Fades are opacity ramps (not hard cutoffs) to avoid popping. Thresholds
 * are the UI-SPEC contract defaults (renderer may tune ±0.05 with rationale).
 */
export function visiblePrimitivesForScale(scale: number): PrimitiveOpacities {
  const decoration = ramp(scale, 0.55, 0.6); // avatars + badges fade band
  const chips = ramp(scale, 0.3, 0.35); // chips fade band
  return {
    dots: 1,
    strokes: 1,
    chips,
    avatars: decoration,
    badges: decoration,
  };
}
