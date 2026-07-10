import { Container, Graphics, Text } from "pixi.js";
import {
  DASH_PATTERN,
  sanitizeChipLabel,
  splitPolylineIntoDashes,
  type Point,
} from "./scene-math";

/**
 * Pooled branch + tag ref chips for the GitGowen canvas (GRAPH-06 / GRAPH-07).
 *
 * A branch chip is a rounded rectangle (corner radius 4px) in the HEAD commit's
 * lane color `L` (fill L@15%, border L, `--foreground` 12px label, D-11). A tag
 * chip is SHAPE-DISTINCT — a pointed/left-notch label in the muted family (fill
 * `--muted`@15%, border `--border`, `--muted-foreground` 12px label) — so
 * GRAPH-07 holds without relying on color (D-14). Distinction is carried by
 * SHAPE FIRST (rounded rect vs pointed notch).
 *
 * Every chip is a pooled `Container` of one `Graphics` (background + border) and
 * one `Text` (label); the pool acquires/releases per visible-row window and the
 * whole chip container is gated per zoom band by the panel (Task 3 / D-17), so
 * chips count toward — and stay within — the ≤500 live-object budget (GRAPH-14).
 *
 * Label safety (threat model T-24-04-02): every ref name passes through
 * `sanitizeChipLabel` and is rendered ONLY as a Pixi `Text` — never assigned to
 * any HTML/DOM sink. This module imports Pixi; the pure helpers it depends on
 * (`sanitizeChipLabel`, dash geometry) live in the Pixi-free `scene-math.ts`.
 */

/** Horizontal / vertical padding inside a chip, in pixels (project 4-grid). */
const PAD_X = 6;
const PAD_Y = 3;
/** Left-notch depth for the pointed tag-chip shape. */
const TAG_NOTCH = 5;
/** Gap between the commit dot and the chip's left edge. */
const CHIP_OFFSET_X = 10;
const LABEL_FONT_SIZE = 12;
const BRANCH_RADIUS = 4;
const GHOST_ALPHA = 0.35;

/** One pooled chip: a container with its background Graphics + label Text. */
export interface ChipObject {
  container: Container;
  gfx: Graphics;
  label: Text;
}

/** Style inputs for a branch chip (lane-colored, GRAPH-06 / D-11). */
export interface BranchChipStyle {
  /** Lane color `L` for fill + border. */
  laneColor: number;
  /** `--foreground` label color. */
  foreground: number;
}

/** Style inputs for a tag chip (muted family, GRAPH-07 / D-14). */
export interface TagChipStyle {
  /** `--muted` fill color. */
  muted: number;
  /** `--border` border color. */
  border: number;
  /** `--muted-foreground` label color. */
  mutedForeground: number;
}

/** A pool of ref chips added to a single dedicated container. */
export interface ChipPool {
  /** Parent container holding every chip (add this to the viewport). */
  container: Container;
  /** Acquire a chip (reused from the free list when possible). */
  acquire(): ChipObject;
  /** Hide a chip and return it to the free list. */
  release(chip: ChipObject): void;
  /** Hide + free every currently-live chip (used before a full rebuild). */
  releaseAll(): void;
  /** Destroy the container and every chip. */
  destroy(): void;
}

/**
 * Build a chip pool. Chips are created lazily on `acquire`; released chips are
 * hidden and reused so panning a large repo never recreates chip objects
 * per-frame (RESEARCH Pitfall 3).
 */
export function createChipPool(): ChipPool {
  const container = new Container();
  const free: ChipObject[] = [];
  const live = new Set<ChipObject>();

  function acquire(): ChipObject {
    let chip = free.pop();
    if (!chip) {
      const c = new Container();
      const gfx = new Graphics();
      const label = new Text({
        text: "",
        style: { fontSize: LABEL_FONT_SIZE, fill: 0xffffff },
      });
      c.addChild(gfx);
      c.addChild(label);
      c.eventMode = "static"; // hover/tooltip wiring is 24-06
      container.addChild(c);
      chip = { container: c, gfx, label };
    }
    chip.container.visible = true;
    live.add(chip);
    return chip;
  }

  function release(chip: ChipObject): void {
    chip.container.visible = false;
    if (live.delete(chip)) free.push(chip);
  }

  function releaseAll(): void {
    for (const chip of [...live]) release(chip);
  }

  function destroy(): void {
    container.destroy({ children: true });
    free.length = 0;
    live.clear();
  }

  return { container, acquire, release, releaseAll, destroy };
}

/** Stroke a dashed border around a rectangle outline (ghost styling, D-09). */
function strokeDashedRect(
  gfx: Graphics,
  w: number,
  h: number,
  color: number,
  extraLeftNotch: number
): void {
  // Approximate the chip outline as a polyline and dash it (Pixi v8 has no
  // native dashed stroke). For a tag chip the left edge is the notch point.
  const outline: Point[] = extraLeftNotch
    ? [
        { x: extraLeftNotch, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: extraLeftNotch, y: h },
        { x: 0, y: h / 2 },
        { x: extraLeftNotch, y: 0 },
      ]
    : [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
        { x: 0, y: 0 },
      ];
  for (const d of splitPolylineIntoDashes(outline, DASH_PATTERN)) {
    gfx
      .moveTo(d.x1, d.y1)
      .lineTo(d.x2, d.y2)
      .stroke({ width: 1, color, alpha: GHOST_ALPHA });
  }
}

/**
 * Render a branch chip: a rounded rectangle in lane color `L`, floating to the
 * right of the branch HEAD dot at `(dotX, dotY)`. `ghost` (default off) draws it
 * at alpha 0.35 with a dashed border for unreachable HEADs (D-09).
 */
export function renderBranchChip(
  chip: ChipObject,
  dotX: number,
  dotY: number,
  rawLabel: string,
  style: BranchChipStyle,
  ghost = false
): void {
  const text = sanitizeChipLabel(rawLabel);
  chip.label.text = text;
  chip.label.style.fill = style.foreground;
  chip.label.style.fontSize = LABEL_FONT_SIZE;
  chip.label.x = PAD_X;
  chip.label.y = PAD_Y;

  const w = chip.label.width + PAD_X * 2;
  const h = chip.label.height + PAD_Y * 2;

  chip.gfx.clear();
  chip.gfx
    .roundRect(0, 0, w, h, BRANCH_RADIUS)
    .fill({ color: style.laneColor, alpha: ghost ? GHOST_ALPHA * 0.4 : 0.15 });
  if (ghost) {
    strokeDashedRect(chip.gfx, w, h, style.laneColor, 0);
  } else {
    chip.gfx.stroke({ width: 1, color: style.laneColor, alpha: 1 });
  }

  chip.container.x = dotX + CHIP_OFFSET_X;
  chip.container.y = dotY - h / 2;
  chip.container.alpha = ghost ? GHOST_ALPHA : 1;
}

/**
 * Render a tag chip: a pointed/left-notch label in the muted family, adjacent to
 * the tagged commit dot at `(dotX, dotY)`. The left-notch shape is the GRAPH-07
 * distinction from the rounded branch chip (D-14). `ghost` mirrors D-09.
 */
export function renderTagChip(
  chip: ChipObject,
  dotX: number,
  dotY: number,
  rawLabel: string,
  style: TagChipStyle,
  ghost = false
): void {
  const text = sanitizeChipLabel(rawLabel);
  chip.label.text = text;
  chip.label.style.fill = style.mutedForeground;
  chip.label.style.fontSize = LABEL_FONT_SIZE;
  chip.label.x = TAG_NOTCH + PAD_X;
  chip.label.y = PAD_Y;

  const w = chip.label.width + TAG_NOTCH + PAD_X * 2;
  const h = chip.label.height + PAD_Y * 2;

  // Left-notch polygon: a pointed label whose tip points at the dot.
  const poly = [TAG_NOTCH, 0, w, 0, w, h, TAG_NOTCH, h, 0, h / 2];

  chip.gfx.clear();
  chip.gfx
    .poly(poly)
    .fill({ color: style.muted, alpha: ghost ? GHOST_ALPHA * 0.4 : 0.15 });
  if (ghost) {
    strokeDashedRect(chip.gfx, w, h, style.border, TAG_NOTCH);
  } else {
    chip.gfx.stroke({ width: 1, color: style.border, alpha: 1 });
  }

  chip.container.x = dotX + CHIP_OFFSET_X;
  chip.container.y = dotY - h / 2;
  chip.container.alpha = ghost ? GHOST_ALPHA : 1;
}
