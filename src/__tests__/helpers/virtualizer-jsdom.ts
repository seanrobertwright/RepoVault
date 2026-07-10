import { vi } from "vitest";

/**
 * Give `@tanstack/react-virtual` a working viewport under jsdom.
 *
 * jsdom reports zero-size layout and lacks `ResizeObserver` / `scrollTo` /
 * `scrollIntoView`, so a virtualized list windows to nothing and renders no rows.
 * This patches the minimum surface the virtualizer reads — the ResizeObserver
 * callback is FIRED with a real size (v3 takes the viewport height from there),
 * plus a non-zero `getBoundingClientRect` fallback and the scroll stubs the
 * deep-link effect calls.
 *
 * Call in `beforeAll` and invoke the returned teardown in `afterAll` so the
 * global/prototype patches never leak into other test files (this project runs
 * some suites non-parallel in one environment).
 */
export function installVirtualizerJsdom(height = 600, width = 800): () => void {
  const saved = {
    scrollIntoView: Element.prototype.scrollIntoView,
    scrollTo: Element.prototype.scrollTo,
    getBoundingClientRect: Element.prototype.getBoundingClientRect,
    ResizeObserver: (globalThis as { ResizeObserver?: unknown }).ResizeObserver,
  };

  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo =
    vi.fn() as unknown as typeof Element.prototype.scrollTo;
  Element.prototype.getBoundingClientRect = vi.fn(() => ({
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })) as unknown as typeof Element.prototype.getBoundingClientRect;

  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    cb: (entries: unknown[], obs: unknown) => void;
    constructor(cb: (entries: unknown[], obs: unknown) => void) {
      this.cb = cb;
    }
    observe(el: Element) {
      this.cb(
        [
          {
            target: el,
            contentRect: { width, height },
            borderBoxSize: [{ inlineSize: width, blockSize: height }],
          },
        ],
        this
      );
    }
    unobserve() {}
    disconnect() {}
  };

  return () => {
    Element.prototype.scrollIntoView = saved.scrollIntoView;
    Element.prototype.scrollTo = saved.scrollTo;
    Element.prototype.getBoundingClientRect = saved.getBoundingClientRect;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
      saved.ResizeObserver;
  };
}
