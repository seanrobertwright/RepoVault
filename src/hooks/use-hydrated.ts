import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};

/**
 * False on the server and while React hydrates its markup, true afterwards. Use it
 * to hold back output that only the browser can produce.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
}
