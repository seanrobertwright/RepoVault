"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function GridOverlay({ className }: { className?: string }) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className
      )}
    >
      {/* Grid lines every ~60px */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(var(--primary) 1px, transparent 1px), linear-gradient(90deg, var(--primary) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          opacity: 0.07,
        }}
      />

      {/* Scanline sweep - a horizontal band that moves top to bottom */}
      {!reducedMotion && (
        <>
          <style
            dangerouslySetInnerHTML={{
              __html: `
@keyframes grid-scanline-sweep {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(calc(100vh + 100%)); }
}
`,
            }}
          />
          <div
            className="absolute left-0 right-0 h-24"
            style={{
              background:
                "linear-gradient(to bottom, transparent, oklch(from var(--primary) l c h / 0.05), transparent)",
              animation: "grid-scanline-sweep 8s linear infinite",
            }}
          />
        </>
      )}
    </div>
  );
}
