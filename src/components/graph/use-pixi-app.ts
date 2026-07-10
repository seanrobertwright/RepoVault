"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Application } from "pixi.js";

/**
 * Leak-free Pixi v8 Application lifecycle across React unmount / Fast Refresh
 * (GRAPH-13 — the headline risk this plan owns), implementing RESEARCH Pattern 1
 * exactly.
 *
 * `Application.init()` is async, so it races the effect cleanup. We guard it with
 * an `AbortController`: if the component unmounts (or Fast Refresh re-runs the
 * effect) while `init()` is still pending, the resolved app is destroyed
 * immediately and never appended. On a normal unmount, the full-option
 * `destroy(true, { children, texture, textureSource })` releases the WebGL
 * context so it does NOT accumulate across navigate-away-and-back cycles.
 *
 * `destroy` is wrapped in try/catch to absorb the documented v8 destroy-on-null
 * crashes (issues #11667 / #11694 / #10586). We NEVER call `destroy` on an app
 * whose `init()` never resolved — the abort path is the only teardown for that
 * case.
 *
 * @param canvasHost host div the WebGL canvas is appended into (also `resizeTo`)
 * @param onReady    invoked once with the ready app so the caller can build the
 *                   scene / viewport. Read through a ref so its identity changing
 *                   never re-runs the mount effect (no context churn).
 */
export function usePixiApp(
  canvasHost: RefObject<HTMLDivElement | null>,
  onReady?: (app: Application) => void
): RefObject<Application | null> {
  const appRef = useRef<Application | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = canvasHost.current;
    if (!host) return;

    const ac = new AbortController();
    const app = new Application();

    (async () => {
      await app.init({
        antialias: true,
        backgroundAlpha: 0, // let the D-03 card chrome show through
        resolution: window.devicePixelRatio,
        autoDensity: true,
        preference: "webgl", // WebGPU deferred (RESEARCH OQ4)
        resizeTo: host, // fill the contained card
      });

      // Unmounted / Fast-Refreshed during the await → tear down now, never append.
      if (ac.signal.aborted) {
        try {
          app.destroy(true, { children: true, texture: true, textureSource: true });
        } catch {
          /* v8 destroy-on-null guard */
        }
        return;
      }

      host.appendChild(app.canvas);
      appRef.current = app;
      onReadyRef.current?.(app);
    })();

    return () => {
      ac.abort();
      const a = appRef.current;
      appRef.current = null;
      if (a) {
        try {
          a.destroy(true, { children: true, texture: true, textureSource: true });
        } catch {
          /* v8 destroy-on-null guard, issues #11667/#11694 */
        }
      }
    };
  }, [canvasHost]);

  return appRef;
}
