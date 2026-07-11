"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Track an element's content width via ResizeObserver. Used to make the graph's
 * detail panel responsive to its OWN width rather than the window's — so the
 * dock-vs-sheet choice is correct in both the full-width route and the narrower
 * slide-in pane (a window media query can't tell those apart). Returns 0 until
 * first measure.
 */
export function useContainerWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === "number") setWidth(w);
    });
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, [ref]);

  return width;
}
