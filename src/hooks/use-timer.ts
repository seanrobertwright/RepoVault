import { useCallback, useEffect, useRef } from "react";

/**
 * One timer for a component. Starting it again replaces the pending one, and unmounting
 * clears it.
 */
export function useTimer(): (callback: () => void, delayMs: number) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback((callback, delayMs) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(callback, delayMs);
  }, []);
}
