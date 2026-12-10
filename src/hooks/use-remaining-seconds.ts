import { useCallback, useSyncExternalStore } from "react";

/**
 * Whole seconds until `resetMs`, rounded up, so 0 means it has passed. Null on the
 * server and while React hydrates its markup, where the clock would not match.
 *
 * Every tick reads the clock again instead of counting down, so a throttled
 * background tab cannot drift.
 */
export function useRemainingSeconds(resetMs: number): number | null {
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (resetMs <= Date.now()) return () => {};
      const id = setInterval(() => {
        onTick();
        if (resetMs <= Date.now()) clearInterval(id);
      }, 1000);
      return () => clearInterval(id);
    },
    [resetMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.max(0, Math.ceil((resetMs - Date.now()) / 1000)),
    () => null,
  );
}
