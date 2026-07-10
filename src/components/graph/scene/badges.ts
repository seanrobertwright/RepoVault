import { Container, Graphics, Text } from "pixi.js";
import { badgeColorForType } from "./badge-palette";

/**
 * Pooled inline AI-classification type badges (GRAPH-10 / D-13).
 *
 * Each badge is a small pill drawn inline on a commit row — text + 1px border at
 * the fixed semantic color (`badgeColorForType`), fill at the same color ~12%
 * alpha — mirroring the existing `filter-chips.tsx` idiom (`color+"40"` border /
 * `color+"10"` bg). The color is THEME-INDEPENDENT (D-13): it comes from the
 * fixed 11-type palette, never a CSS token, so badge hues stay identical across
 * all 6 synthwave themes while lanes re-tint.
 *
 * Badges are pooled and added to a dedicated container the panel gates per zoom
 * band (D-17), keeping them inside the ≤500 live-object budget (GRAPH-14). Color
 * + parse logic lives in the Pixi-free `badge-palette.ts` (unit-tested); this
 * module is type-checked + human-checked (WebGL is not jsdom-testable).
 */

const PAD_X = 5;
const PAD_Y = 2;
const RADIUS = 4;
const LABEL_FONT_SIZE = 11;
const GHOST_ALPHA = 0.35;
const FILL_ALPHA = 0.12;

/** One pooled badge: a container with its pill Graphics + label Text. */
export interface BadgeObject {
  container: Container;
  gfx: Graphics;
  label: Text;
}

/** A pool of type badges added to a single dedicated container. */
export interface BadgePool {
  container: Container;
  acquire(): BadgeObject;
  release(badge: BadgeObject): void;
  releaseAll(): void;
  destroy(): void;
}

/** Build a badge pool; badges are created lazily and reused (no per-frame churn). */
export function createBadgePool(): BadgePool {
  const container = new Container();
  const free: BadgeObject[] = [];
  const live = new Set<BadgeObject>();

  function acquire(): BadgeObject {
    let badge = free.pop();
    if (!badge) {
      const c = new Container();
      const gfx = new Graphics();
      const label = new Text({
        text: "",
        style: { fontSize: LABEL_FONT_SIZE, fill: 0xffffff },
      });
      c.addChild(gfx);
      c.addChild(label);
      container.addChild(c);
      badge = { container: c, gfx, label };
    }
    badge.container.visible = true;
    live.add(badge);
    return badge;
  }

  function release(badge: BadgeObject): void {
    badge.container.visible = false;
    if (live.delete(badge)) free.push(badge);
  }

  function releaseAll(): void {
    for (const badge of [...live]) release(badge);
  }

  function destroy(): void {
    container.destroy({ children: true });
    free.length = 0;
    live.clear();
  }

  return { container, acquire, release, releaseAll, destroy };
}

/**
 * Render an inline type-badge pill at `(x, y)` for a commit's primary type. The
 * label is the type string; its color is the fixed semantic hex (D-13). `ghost`
 * (default off) draws it at alpha 0.35 for unreachable commits (D-09).
 */
export function renderTypeBadge(
  badge: BadgeObject,
  x: number,
  y: number,
  type: string,
  ghost = false
): void {
  const color = badgeColorForType(type);
  badge.label.text = type;
  badge.label.style.fill = color;
  badge.label.style.fontSize = LABEL_FONT_SIZE;
  badge.label.x = PAD_X;
  badge.label.y = PAD_Y;

  const w = badge.label.width + PAD_X * 2;
  const h = badge.label.height + PAD_Y * 2;

  badge.gfx
    .clear()
    .roundRect(0, 0, w, h, RADIUS)
    .fill({ color, alpha: FILL_ALPHA })
    .stroke({ width: 1, color, alpha: ghost ? GHOST_ALPHA : 1 });

  badge.container.x = x;
  badge.container.y = y - h / 2;
  badge.container.alpha = ghost ? GHOST_ALPHA : 1;
}
