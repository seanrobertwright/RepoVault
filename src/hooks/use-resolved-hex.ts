"use client";

import { useState, useEffect } from "react";

/**
 * Resolve a CSS custom property to a hex colour string.
 * Uses a throwaway canvas context so the browser handles oklch → rgb conversion.
 */
export function useResolvedHex(
  property: string,
  fallback = "#00ffff"
): string {
  const [hex, setHex] = useState(fallback);

  useEffect(() => {
    function resolve() {
      const raw = getComputedStyle(document.documentElement)
        .getPropertyValue(property)
        .trim();
      if (!raw) return fallback;

      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d");
      if (!ctx) return fallback;

      ctx.fillStyle = raw;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return (
        "#" +
        [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")
      );
    }

    setHex(resolve());

    // Re-resolve when theme changes
    const observer = new MutationObserver(() => setHex(resolve()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => observer.disconnect();
  }, [property, fallback]);

  return hex;
}
