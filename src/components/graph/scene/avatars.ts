import { Assets, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import { avatarUrlFor, initialsFor, isAllowedAvatarUrl } from "./avatar-url";

/**
 * Deduped, lazy author avatars with an initials fallback (GRAPH-09).
 *
 * Each distinct `authorLogin` loads its image AT MOST ONCE via a shared
 * `Map<login, Promise<Texture>>` texture cache (dedupe — no "avatar storm"), and
 * ONLY for commits in the visible-row window the panel drives (lazy — no eager
 * preload). Every URL is hard-constructed by `avatarUrlFor` and MUST pass
 * `isAllowedAvatarUrl` before any `Assets.load` (defense-in-depth over the
 * allowlist that already lives in `avatar-url.ts`, T-24-04-01). A null login, a
 * disallowed URL, or a failed load degrades to `initialsFor(authorName)` drawn
 * over an `L`-tinted circle — never a broken image, never an un-allowlisted fetch.
 *
 * Avatars are pooled and added to a single dedicated container so the panel gates
 * the whole layer per zoom band (Task 3 / D-17), keeping them inside the ≤500
 * live-object budget (GRAPH-14). The pure URL/host/initials logic is unit-tested
 * in `avatar-url.ts`; this Pixi module is type-checked + human-checked (WebGL is
 * not jsdom-testable, RESEARCH Pitfall 5).
 */

/**
 * Avatar sprite radius — 20px diameter on a 32px row leaves a ~10px vertical gap
 * between rings (no crowded edge-to-edge column, GRAPH-09). The `?s=32` avatar
 * texture is downscaled crisply into the smaller ring. Single source of truth:
 * `CommitGraphPanel` imports this exact value for its `decoBaseX` offset (no drift).
 */
export const AVATAR_RADIUS = 10;
const RING_WIDTH = 2;
const GHOST_ALPHA = 0.35;

/** One pooled avatar: image sprite (masked) + initials-over-circle fallback. */
export interface AvatarObject {
  container: Container;
  ring: Graphics;
  circleMask: Graphics;
  sprite: Sprite;
  fallback: Graphics;
  initials: Text;
  /** Monotonic token guarding against pool reuse resolving a stale load. */
  token: number;
}

/** Options describing the author + styling for one avatar render. */
export interface AvatarRenderOptions {
  authorLogin: string | null;
  authorName: string;
  /** Lane color `L` for the ring + initials-circle tint. */
  laneColor: number;
  /** Ghost (unreachable) styling: alpha 0.35 (D-09). */
  ghost?: boolean;
}

/** A pooled avatar layer with a shared per-login texture cache. */
export interface AvatarLayer {
  container: Container;
  acquire(): AvatarObject;
  release(obj: AvatarObject): void;
  releaseAll(): void;
  /** Position + populate an avatar (image if available, else initials). */
  render(obj: AvatarObject, x: number, y: number, opts: AvatarRenderOptions): void;
  destroy(): void;
}

/**
 * Build an avatar layer. The texture cache is instance-level so `destroy` frees
 * it with the layer; each login maps to a single in-flight/settled
 * `Promise<Texture>` so repeated renders of the same author never re-fetch.
 */
export function createAvatarLayer(): AvatarLayer {
  const container = new Container();
  const free: AvatarObject[] = [];
  const live = new Set<AvatarObject>();
  const textureCache = new Map<string, Promise<Texture>>();

  function loadTexture(login: string): Promise<Texture> {
    let cached = textureCache.get(login);
    if (!cached) {
      const url = avatarUrlFor(login);
      cached = isAllowedAvatarUrl(url)
        ? Assets.load<Texture>(url)
        : Promise.reject(new Error("avatar url not allowlisted"));
      textureCache.set(login, cached);
    }
    return cached;
  }

  function acquire(): AvatarObject {
    let obj = free.pop();
    if (!obj) {
      const c = new Container();
      const ring = new Graphics();
      const circleMask = new Graphics();
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.mask = circleMask;
      const fallback = new Graphics();
      const initials = new Text({
        text: "",
        style: { fontSize: 10, fill: 0xffffff },
      });
      initials.anchor.set(0.5);
      c.addChild(fallback, initials, sprite, circleMask, ring);
      c.eventMode = "static"; // hover/tooltip wiring is 24-06
      container.addChild(c);
      obj = { container: c, ring, circleMask, sprite, fallback, initials, token: 0 };
    }
    obj.container.visible = true;
    live.add(obj);
    return obj;
  }

  function release(obj: AvatarObject): void {
    obj.token++; // invalidate any in-flight load targeting this object
    obj.container.visible = false;
    if (live.delete(obj)) free.push(obj);
  }

  function releaseAll(): void {
    for (const obj of [...live]) release(obj);
  }

  function showInitials(obj: AvatarObject, name: string, laneColor: number): void {
    obj.sprite.visible = false;
    obj.ring.visible = false;
    obj.fallback.visible = true;
    obj.initials.visible = true;
    obj.fallback
      .clear()
      .circle(0, 0, AVATAR_RADIUS)
      .fill({ color: laneColor, alpha: 0.35 })
      .stroke({ width: RING_WIDTH, color: laneColor });
    obj.initials.text = initialsFor(name);
  }

  function showImage(obj: AvatarObject, texture: Texture, laneColor: number): void {
    obj.sprite.texture = texture;
    obj.sprite.width = AVATAR_RADIUS * 2;
    obj.sprite.height = AVATAR_RADIUS * 2;
    obj.sprite.visible = true;
    obj.fallback.visible = false;
    obj.initials.visible = false;
    obj.circleMask
      .clear()
      .circle(0, 0, AVATAR_RADIUS)
      .fill(0xffffff);
    obj.ring.visible = true;
    obj.ring
      .clear()
      .circle(0, 0, AVATAR_RADIUS)
      .stroke({ width: RING_WIDTH, color: laneColor });
  }

  function render(
    obj: AvatarObject,
    x: number,
    y: number,
    opts: AvatarRenderOptions
  ): void {
    obj.container.x = x;
    obj.container.y = y;
    obj.container.alpha = opts.ghost ? GHOST_ALPHA : 1;

    // Start on the initials fallback (also the render while an image loads).
    showInitials(obj, opts.authorName, opts.laneColor);

    const login = opts.authorLogin;
    if (!login) return; // no GitHub login → initials only, no fetch

    const url = avatarUrlFor(login);
    if (!isAllowedAvatarUrl(url)) return; // defense-in-depth → initials only

    const token = ++obj.token;
    loadTexture(login)
      .then((texture) => {
        if (obj.token !== token) return; // pool reused this object meanwhile
        showImage(obj, texture, opts.laneColor);
      })
      .catch(() => {
        /* load failed → stays on the initials fallback (no throw) */
      });
  }

  function destroy(): void {
    container.destroy({ children: true });
    free.length = 0;
    live.clear();
    textureCache.clear();
  }

  return { container, acquire, release, releaseAll, render, destroy };
}
