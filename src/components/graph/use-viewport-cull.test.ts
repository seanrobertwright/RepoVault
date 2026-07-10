import { describe, it, expect } from "vitest";
import {
  MAX_LIVE,
  reconcileVisible,
  attachViewportCull,
  type CullPool,
  type CullViewport,
} from "./use-viewport-cull";

// GRAPH-05: the pool-backed cull loop keeps live display objects ≤500 across a
// 5,000-position fixture. jsdom has no pixi-viewport, so a fake counter pool + a
// fake viewport (mutable top/bottom + handler registry) stand in (RESEARCH Pitfall 5).

/** Fake pool: records which indices are live and how many acquire/release calls fired. */
function makeFakePool() {
  const live = new Set<number>();
  let acquires = 0;
  let releases = 0;
  const pool: CullPool = {
    acquire(index) {
      live.add(index);
      acquires++;
    },
    release(index) {
      live.delete(index);
      releases++;
    },
    liveCount: () => live.size,
  };
  return {
    pool,
    live,
    get acquires() {
      return acquires;
    },
    get releases() {
      return releases;
    },
  };
}

/** Fake pixi-viewport: mutable world rect + a tiny event registry. */
function makeFakeViewport() {
  const handlers: Record<string, Array<() => void>> = {};
  const vp = {
    top: 0,
    bottom: 0,
    on(event: string, fn: () => void) {
      (handlers[event] ??= []).push(fn);
    },
    off(event: string, fn: () => void) {
      handlers[event] = (handlers[event] ?? []).filter((h) => h !== fn);
    },
  };
  const emit = (event: string) => (handlers[event] ?? []).forEach((h) => h());
  return { vp: vp as CullViewport & { top: number; bottom: number }, emit, handlers };
}

describe("reconcileVisible", () => {
  it("acquires indices that entered and releases those that left", () => {
    const fp = makeFakePool();
    let live = new Set<number>();
    live = reconcileVisible([0, 1, 2], live, fp.pool);
    expect([...live].sort()).toEqual([0, 1, 2]);
    expect(fp.acquires).toBe(3);

    // Pan forward: 0 leaves, 3 enters.
    live = reconcileVisible([1, 2, 3], live, fp.pool);
    expect([...live].sort()).toEqual([1, 2, 3]);
    expect(fp.releases).toBe(1); // only 0 released
    expect(fp.acquires).toBe(4); // only 3 newly acquired
    expect(fp.live.has(0)).toBe(false);
  });

  it("clamps the live set to maxLive regardless of how many are visible", () => {
    const fp = makeFakePool();
    const visible = Array.from({ length: 5000 }, (_, i) => i);
    const live = reconcileVisible(visible, new Set(), fp.pool, MAX_LIVE);
    expect(live.size).toBe(MAX_LIVE);
    expect(fp.pool.liveCount()).toBe(MAX_LIVE);
  });
});

describe("attachViewportCull", () => {
  const positions = Array.from({ length: 5000 }, (_, i) => ({ row: i }));

  it("runs an initial cull and re-culls on moved/zoomed, staying <=500 live", () => {
    const fp = makeFakePool();
    const { vp, emit } = makeFakeViewport();
    vp.top = 0;
    vp.bottom = 640; // ~20 rows

    const detach = attachViewportCull(vp, positions, {
      pool: fp.pool,
      rowHeight: 32,
      overscan: 20,
    });

    // Initial cull happened synchronously.
    expect(fp.pool.liveCount()).toBeGreaterThan(0);
    expect(fp.pool.liveCount()).toBeLessThanOrEqual(500);
    const rowsNearTop = [...fp.live].every((i) => i <= 40);
    expect(rowsNearTop).toBe(true);

    // Pan to the far end and fire "moved": the window follows, still bounded.
    vp.top = 4000 * 32;
    vp.bottom = 4000 * 32 + 640;
    emit("moved");
    expect(fp.pool.liveCount()).toBeLessThanOrEqual(500);
    expect([...fp.live].every((i) => i >= 3900)).toBe(true);

    // Zoom out to reveal a huge span: the hard cap still holds.
    vp.top = 0;
    vp.bottom = 5000 * 32;
    emit("zoomed");
    expect(fp.pool.liveCount()).toBe(500);

    detach();
    expect(fp.pool.liveCount()).toBe(0); // detach releases everything
  });
});
