import { Application, Container, Graphics, Sprite, Texture } from "pixi.js";
import { LAYOUT_SPACING, type Position } from "@/lib/graph/layout";
import { laneColorFor } from "../theme-colors";
import { defaultBranchDisplayLane, laneX, rowY } from "./scene-math";

/**
 * Pooled, tintable commit dots (GRAPH-03 / GRAPH-08 / GRAPH-11).
 *
 * Every dot is a `Sprite` over ONE shared white-circle texture, so re-coloring is
 * a per-sprite `.tint` assignment (a GPU multiply) — no per-dot geometry and no
 * `Graphics.clear()` storm (RESEARCH Pitfall 3). The pool hands out sprites to the
 * cull loop (`use-viewport-cull`) which acquires/releases by row window, keeping
 * the live set ≤500 (GRAPH-05). `placeDot` also applies the GRAPH-08 default-lane
 * swap so the default branch draws at `x = laneGutter`.
 */

export interface DotPool {
  /** Parent container holding all dot sprites (add this to the viewport). */
  container: Container;
  /** Acquire a visible sprite (reused from the free list when possible). */
  acquire(): Sprite;
  /** Hide a sprite and return it to the free list. */
  release(sprite: Sprite): void;
  /** Destroy the container, every sprite, and the shared texture. */
  destroy(): void;
}

/**
 * Build a dot pool over a shared circle texture generated from the renderer.
 * The texture is white so `.tint` produces the lane color exactly.
 */
export function createDotPool(app: Application, opts?: { radius?: number }): DotPool {
  const radius = opts?.radius ?? LAYOUT_SPACING.nodeRadius;

  const template = new Graphics().circle(0, 0, radius).fill(0xffffff);
  const texture: Texture = app.renderer.generateTexture(template);
  template.destroy();

  const container = new Container();
  const free: Sprite[] = [];

  function acquire(): Sprite {
    let sprite = free.pop();
    if (!sprite) {
      sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.eventMode = "static"; // v8 interactivity opt-in (chips/hover in 24-04)
      container.addChild(sprite);
    }
    sprite.visible = true;
    return sprite;
  }

  function release(sprite: Sprite): void {
    sprite.visible = false;
    free.push(sprite);
  }

  function destroy(): void {
    container.destroy({ children: true });
    texture.destroy(true);
    free.length = 0;
  }

  return { container, acquire, release, destroy };
}

/**
 * Position + tint a pooled dot for one laid-out commit. `displayLane` applies the
 * GRAPH-08 swap; `tint` is the lane color (D-11); unreachable commits carry the
 * D-09 ghost alpha (they are hidden by default in 24-03 — the reveal toggle is
 * 24-04 — but the styling lives here so the toggle only has to flip visibility).
 */
export function placeDot(
  sprite: Sprite,
  pos: Position,
  defaultLane: number,
  laneColors: number[]
): void {
  const displayLane = defaultBranchDisplayLane(pos.laneIdx, defaultLane);
  sprite.x = laneX(displayLane);
  sprite.y = rowY(pos.row);
  sprite.tint = laneColorFor(displayLane, laneColors);
  sprite.alpha = pos.unreachable ? 0.35 : 1;
}
