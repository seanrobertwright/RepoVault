/**
 * Pure, framework-free geometry for the GitGowen row-graph gutter (24-11).
 *
 * One offset model drives BOTH the DOM rows and the SVG gutter overlay so they
 * stay pixel-aligned: `layoutRowItems` assigns each row item an absolute `top`
 * and `height`, and `buildGutterModel` places each commit dot at the row's
 * vertical center in its lane column. The absolute per-item offsets are
 * deliberately virtualization-shaped for 24-12.
 *
 * Geometry carries lane INDEX only — never a color — so a theme re-tint (GRAPH-11)
 * is a pure color remap at render time with no geometry rebuild. React/Pixi/DOM
 * are never imported here (RESEARCH Pitfall 5): the curve + default-lane swap are
 * reused from `scene/scene-math`, and everything unit-tests as plain functions.
 */

import {
  bezierControlPoints,
  defaultBranchDisplayLane,
} from "@/components/graph/scene/scene-math";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";
import type { RowItem } from "./row-graph-model";

/** Fixed height of a commit row, in px (matches the approved mockup `--row`). */
export const ROW_HEIGHT = 36;
/** Fixed height of a day-separator item, in px. */
export const DAYSEP_HEIGHT = 22;
/** Leading gutter padding before the first lane column, in px. */
export const GUTTER_LEADING_X = 24;
/** Horizontal distance between adjacent lane columns, in px. */
export const GUTTER_LANE_WIDTH = 28;
/** Commit-dot ring radius, in px (the natural, uncompressed size). */
export const DOT_RADIUS = 9;
/** Filled inner-core radius of a merge dot, in px. */
export const MERGE_CORE_RADIUS = 3.4;
/** Fixed width of the branch/tag chip column, in px (matches mockup `--branchcol`). */
export const BRANCH_COL_WIDTH = 158;

/**
 * Adaptive gutter sizing (24-13 fix). A repo with many parallel branches produces
 * dozens of lanes; at the natural 28px pitch that made the gutter column wider
 * than the viewport, forcing a horizontal page scrollbar AND collapsing the
 * `minmax(0,1fr)` message column to zero. Instead the gutter column is budgeted
 * from the available width so the message + meta columns always fit, compressing
 * the lane pitch (and dot radius) only when the lane count demands it.
 */
/** Hard cap on the gutter column so a wide graph never starves the message column. */
export const GUTTER_HARD_MAX = 420;
/** Estimated width of the meta column (badge + avatar + time) reserved from budget. */
export const META_EST_WIDTH = 180;
/** Minimum width the message column must keep when budgeting the gutter. */
export const MESSAGE_MIN_WIDTH = 220;
/** Smallest legible dot radius when the pitch is compressed. */
export const MIN_DOT_RADIUS = 2.5;

/** Display lane (0-based) → pixel x of that lane's line / dot centers at `laneWidth`. */
export function gutterX(displayLane: number, laneWidth: number = GUTTER_LANE_WIDTH): number {
  return GUTTER_LEADING_X + displayLane * laneWidth;
}

/** Total gutter width for `laneCount` lanes at `laneWidth` (trailing padding included). */
export function gutterWidth(
  laneCount: number,
  laneWidth: number = GUTTER_LANE_WIDTH
): number {
  return GUTTER_LEADING_X + Math.max(laneCount, 1) * laneWidth;
}

/** The adaptive gutter geometry for a given lane count + available panel width. */
export interface GutterLayout {
  /** Per-lane horizontal pitch, in px (≤ {@link GUTTER_LANE_WIDTH}). */
  laneWidth: number;
  /** Dot ring radius scaled to the pitch, in px (≥ {@link MIN_DOT_RADIUS}). */
  dotRadius: number;
  /** The resolved gutter column width, in px. */
  colWidth: number;
}

/**
 * Compute a gutter column width that fits the branch + message + meta columns
 * inside `availableWidth`, compressing the lane pitch when `laneCount` is high.
 *
 * `availableWidth <= 0` (before the container is measured) skips the width budget
 * and only applies the hard cap, so the first paint is reasonable, not starved.
 */
export function computeGutterLayout(
  laneCount: number,
  availableWidth: number
): GutterLayout {
  const lanes = Math.max(laneCount, 1);
  const natural = gutterWidth(lanes); // LEADING + lanes * 28
  const budget =
    availableWidth > 0
      ? Math.max(
          GUTTER_LEADING_X + GUTTER_LANE_WIDTH,
          availableWidth - BRANCH_COL_WIDTH - META_EST_WIDTH - MESSAGE_MIN_WIDTH
        )
      : Number.POSITIVE_INFINITY;
  const colWidth = Math.min(natural, budget, GUTTER_HARD_MAX);
  const laneWidth = Math.min(
    GUTTER_LANE_WIDTH,
    (colWidth - GUTTER_LEADING_X) / lanes
  );
  const dotRadius = Math.max(
    MIN_DOT_RADIUS,
    Math.min(DOT_RADIUS, laneWidth * 0.42)
  );
  // Re-derive the column from the clamped pitch so overlay + grid agree exactly.
  return { laneWidth, dotRadius, colWidth: gutterWidth(lanes, laneWidth) };
}

/** A row item with its absolute vertical placement. */
export type PlacedRowItem = RowItem & { top: number; height: number };

/** Result of {@link layoutRowItems}. */
export interface LayoutResult {
  placed: PlacedRowItem[];
  totalHeight: number;
}

/**
 * Assign each row item a cumulative absolute `top` and its fixed `height`
 * (commits → ROW_HEIGHT, day separators → DAYSEP_HEIGHT). Returns the placed
 * items and the total stacked height.
 */
export function layoutRowItems(items: RowItem[]): LayoutResult {
  let top = 0;
  const placed: PlacedRowItem[] = items.map((item) => {
    const height = item.kind === "commit" ? ROW_HEIGHT : DAYSEP_HEIGHT;
    const withOffset = { ...item, top, height } as PlacedRowItem;
    top += height;
    return withOffset;
  });
  return { placed, totalHeight: top };
}

/** A placed commit dot in the gutter (lane INDEX + geometry only, no color). */
export interface GutterDot {
  sha: string;
  x: number;
  y: number;
  laneIdx: number;
  /** True when the commit is the child of 2+ edges (a merge). */
  merge: boolean;
  /** True when the commit is unreachable (ghosted). */
  ghost: boolean;
  initials: string;
  /** GitHub login for the author-image-in-dot (24-12); null → initials fallback. */
  authorLogin: string | null;
}

/** A cubic-bezier gutter edge (SVG path `d` + parent lane INDEX). */
export interface GutterEdge {
  d: string;
  /** Parent display lane — the render layer maps this to a stroke color. */
  laneIdx: number;
  ghost: boolean;
  /** Min/max y of the edge's two endpoints — lets the gutter window edges (24-12). */
  yTop: number;
  yBottom: number;
}

/** The min→max vertical extent of one lane's dots (its continuous line). */
export interface LaneSpan {
  laneIdx: number;
  /** Pixel x of the lane's vertical line (baked with the active pitch). */
  x: number;
  y1: number;
  y2: number;
}

/** Result of {@link buildGutterModel}. */
export interface GutterModel {
  dots: GutterDot[];
  edges: GutterEdge[];
  laneSpans: LaneSpan[];
  height: number;
}

/**
 * Build the SVG gutter model from the placed row items + the DTO edge set.
 *
 * For each placed commit: `x = gutterX(displayLane)`, `y = top + ROW_HEIGHT/2`,
 * `laneIdx = displayLane`, `merge = (# edges whose childSha === sha) >= 2`,
 * `ghost = unreachable`. The default branch is swapped to the leftmost lane via
 * `defaultBranchDisplayLane` (GRAPH-08). Edges are cubic beziers between two
 * placed dot centers, colored (later) by the PARENT display lane; an edge with a
 * missing endpoint is omitted, never thrown. Lane spans give each lane its
 * continuous vertical line.
 */
export function buildGutterModel(
  placedItems: PlacedRowItem[],
  data: GraphDataDTO,
  defaultLane: number,
  laneWidth: number = GUTTER_LANE_WIDTH
): GutterModel {
  // Merge detection: count edges per child sha across the FULL edge set (a merge
  // is a 2+ parent commit even if one parent is off-slice / unplaced).
  const parentCountByChild = new Map<string, number>();
  for (const e of data.edges) {
    parentCountByChild.set(
      e.childSha,
      (parentCountByChild.get(e.childSha) ?? 0) + 1
    );
  }

  const dots: GutterDot[] = [];
  const centerBySha = new Map<string, { x: number; y: number; ghost: boolean }>();

  for (const item of placedItems) {
    if (item.kind !== "commit") continue;
    const { vm } = item;
    const displayLane = defaultBranchDisplayLane(vm.laneIdx, defaultLane);
    const x = gutterX(displayLane, laneWidth);
    const y = item.top + ROW_HEIGHT / 2;
    const dot: GutterDot = {
      sha: vm.sha,
      x,
      y,
      laneIdx: displayLane,
      merge: (parentCountByChild.get(vm.sha) ?? 0) >= 2,
      ghost: vm.unreachable,
      initials: vm.initials,
      authorLogin: vm.authorLogin,
    };
    dots.push(dot);
    centerBySha.set(vm.sha, { x, y, ghost: vm.unreachable });
  }

  // Edges: cubic bezier between two PLACED dot centers, colored by parent lane.
  const edges: GutterEdge[] = [];
  for (const e of data.edges) {
    const child = centerBySha.get(e.childSha);
    const parent = centerBySha.get(e.parentSha);
    if (!child || !parent) continue;
    const { c1x, c1y, c2x, c2y } = bezierControlPoints(
      child.x,
      child.y,
      parent.x,
      parent.y
    );
    edges.push({
      d: `M${child.x} ${child.y} C ${c1x} ${c1y} ${c2x} ${c2y} ${parent.x} ${parent.y}`,
      laneIdx: defaultBranchDisplayLane(e.toLane, defaultLane),
      ghost: child.ghost || parent.ghost,
      yTop: Math.min(child.y, parent.y),
      yBottom: Math.max(child.y, parent.y),
    });
  }

  // Lane spans: per display lane, the min→max y of its dots.
  const spanByLane = new Map<number, { y1: number; y2: number }>();
  for (const dot of dots) {
    const cur = spanByLane.get(dot.laneIdx);
    if (!cur) {
      spanByLane.set(dot.laneIdx, { y1: dot.y, y2: dot.y });
    } else {
      cur.y1 = Math.min(cur.y1, dot.y);
      cur.y2 = Math.max(cur.y2, dot.y);
    }
  }
  const laneSpans: LaneSpan[] = [...spanByLane.entries()]
    .map(([laneIdx, { y1, y2 }]) => ({ laneIdx, x: gutterX(laneIdx, laneWidth), y1, y2 }))
    .sort((a, b) => a.laneIdx - b.laneIdx);

  const height = placedItems.reduce(
    (max, i) => Math.max(max, i.top + i.height),
    0
  );

  return { dots, edges, laneSpans, height };
}
