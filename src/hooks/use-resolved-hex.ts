"use client";

import { useSyncExternalStore } from "react";

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/** The property's current colour, or null when it is unset or cannot be drawn. */
function resolve(property: string): string | null {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(property)
    .trim();
  if (!raw) return null;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = raw;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}

/**
 * Resolve a CSS custom property to a hex colour string, and again when the theme
 * changes. Uses a throwaway canvas context so the browser handles oklch → rgb
 * conversion. Returns `fallback` on the server.
 */
export function useResolvedHex(
  property: string,
  fallback = "#00ffff"
): string {
  return useSyncExternalStore(
    subscribeToTheme,
    () => resolve(property) ?? fallback,
    () => fallback,
  );
}
