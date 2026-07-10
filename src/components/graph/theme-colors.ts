/**
 * Runtime theme colors for the GitGowen canvas (GRAPH-11 / D-11 / D-12).
 *
 * CSS is the SINGLE source of truth for palette (D-12): the `--chart-1..5` tokens
 * in `globals.css` are re-declared per `[data-theme]`, so this module reads them
 * live via `getComputedStyle` and converts each to a Pixi tint number. There is NO
 * parallel TypeScript palette. Switching themes only re-reads these tokens and
 * reassigns `.tint` on the already-mounted display objects (Task 3) — the Pixi
 * Application is NEVER destroyed or remounted (GRAPH-11).
 *
 * This module is Pixi-free and lifecycle-free: it produces color numbers only.
 *
 * Testability (RESEARCH Pitfall 5): jsdom has no WebGL and returns a null 2d
 * context, so only the hex fast-path + fallback + token mapping are unit-tested.
 * Any non-hex token (e.g. `oklch(...)`) is resolved by painting it into a 1×1
 * Canvas2D surface and reading the pixel back via `getImageData`; that path runs
 * in a real browser and is UAT-verified (24-10, Lane A re-test).
 */

/** Number of lane colors (`--chart-1..5`). Lanes cycle mod this count (D-11). */
const LANE_COLOR_COUNT = 5;

/** Stable fallback tint so the renderer never receives NaN (T-24-03-02). */
export const FALLBACK_LANE_COLOR = 0x808080;

const HEX6 = /^#[0-9a-f]{6}$/i;

/**
 * Convert a CSS color string to a Pixi tint number.
 *
 * - `#rrggbb` fast-path: parsed directly (the only jsdom-testable branch).
 * - Anything else (e.g. `oklch(...)`/`hsl(...)`/`rgb(...)`/named) is painted into a
 *   1×1 Canvas2D surface and read back with `getImageData`, which resolves ANY
 *   valid CSS color in a real browser. jsdom returns a null 2d context, so those
 *   inputs fall through to the fallback under test.
 * - Empty / unparseable / no-context input returns `FALLBACK_LANE_COLOR` — never NaN.
 */
export function cssColorToNumber(css: string): number {
  const trimmed = (css ?? "").trim();
  if (HEX6.test(trimmed)) {
    return parseInt(trimmed.slice(1), 16);
  }
  if (trimmed) {
    const tint = pixelColorViaCanvas(trimmed);
    if (tint !== null) {
      return tint;
    }
  }
  return FALLBACK_LANE_COLOR;
}

/**
 * Browser-only Canvas2D pixel read: paint `css` into a 1×1 context and read the
 * rendered pixel back via `getImageData`, resolving any valid CSS color (`oklch`,
 * `hsl`, `rgb`, named, …) to a tint `(r << 16) | (g << 8) | b`. A sentinel guards
 * invalid input — assign a known sentinel to `fillStyle`, then assign `css`; if
 * `fillStyle` is unchanged (and `css` is not itself the sentinel) the assignment
 * was rejected, so return `null` (garbage must map to the fallback, never a bogus
 * color — preserves the avatars/security expectation). Returns `null` when
 * Canvas2D is unavailable (jsdom / SSR) or anything throws.
 */
function pixelColorViaCanvas(css: string): number | null {
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return null;
    const sentinel = "#010203";
    ctx.fillStyle = sentinel;
    ctx.fillStyle = css;
    if (
      typeof ctx.fillStyle === "string" &&
      ctx.fillStyle.toLowerCase() === sentinel &&
      css.toLowerCase() !== sentinel
    ) {
      return null; // assignment rejected → not a valid color
    }
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return (r << 16) | (g << 8) | b;
  } catch {
    return null;
  }
}

/**
 * Read `--chart-1..5` off `document.documentElement` (the element that carries
 * `[data-theme]`) and map each to a tint number, in order (chart-N → index N-1).
 * Always returns a length-5 array; missing/garbage tokens become the fallback.
 */
export function readLaneColors(): number[] {
  const style = getComputedStyle(document.documentElement);
  const colors: number[] = [];
  for (let n = 1; n <= LANE_COLOR_COUNT; n++) {
    colors.push(cssColorToNumber(style.getPropertyValue(`--chart-${n}`).trim()));
  }
  return colors;
}

/** Lane → color, cycling every 5 lanes (`laneIdx % 5`, D-11). */
export function laneColorFor(laneIdx: number, laneColors: number[]): number {
  return laneColors[laneIdx % LANE_COLOR_COUNT];
}

/**
 * Read a single `[data-theme]` CSS custom property (e.g. `--muted`, `--border`,
 * `--foreground`, `--muted-foreground`) off `document.documentElement` and map it
 * to a Pixi tint number, reusing the same `getImageData` pixel-read + NaN-proof
 * fallback as the lane colors (D-12). `name` is passed WITH its leading `--`.
 *
 * Used by 24-04 chip styling (tag chips read `--muted`/`--border`/
 * `--muted-foreground`; branch chip labels read `--foreground`) so the chip
 * palette re-themes in place with the lanes, from the SAME single CSS source.
 */
export function readThemeColor(name: string): number {
  const style = getComputedStyle(document.documentElement);
  return cssColorToNumber(style.getPropertyValue(name).trim());
}
