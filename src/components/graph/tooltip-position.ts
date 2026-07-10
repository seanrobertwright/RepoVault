/**
 * Pure tooltip placement math (GRAPH-15 / DRAWER-08, D-16).
 *
 * Positions the single HTML-overlay tooltip above-right of the Pixi hit-event
 * global coordinate, flipping horizontally / vertically to stay inside the graph
 * card and finally clamping fully within the card bounds. No React / Pixi imports
 * so it is jsdom-free unit-testable (RESEARCH Pitfall 5).
 */

export interface TooltipSize {
  w: number;
  h: number;
}

export interface CardBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface GlobalPoint {
  x: number;
  y: number;
}

/** Offset (px) between the cursor and the tooltip edge. */
const OFFSET = 8;

/**
 * Compute the `{ left, top }` of the tooltip. Default is above-right of `global`
 * by 8px; if the tooltip would exceed the right edge it flips to the left of the
 * cursor, if it would go above the top edge it flips below the cursor, and the
 * final rect is clamped to stay fully inside `cardBounds`.
 */
export function computeTooltipPosition(
  global: GlobalPoint,
  size: TooltipSize,
  cardBounds: CardBounds
): { left: number; top: number } {
  // Default: above-right of the cursor.
  let left = global.x + OFFSET;
  let top = global.y - size.h - OFFSET;

  // Flip to the left of the cursor if it would overflow the right edge.
  if (left + size.w > cardBounds.right) {
    left = global.x - OFFSET - size.w;
  }
  // Flip below the cursor if it would overflow the top edge.
  if (top < cardBounds.top) {
    top = global.y + OFFSET;
  }

  // Clamp the final rect fully inside the card bounds.
  left = Math.max(cardBounds.left, Math.min(left, cardBounds.right - size.w));
  top = Math.max(cardBounds.top, Math.min(top, cardBounds.bottom - size.h));

  return { left, top };
}
