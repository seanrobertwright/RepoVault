"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const ORBS = [
  {
    className: "h-80 w-80 blur-[120px] -left-20 top-[10%]",
    animName: "glow-orb-drift-1",
    duration: "18s",
  },
  {
    className: "h-96 w-96 blur-[140px] right-[-5%] top-[40%]",
    animName: "glow-orb-drift-2",
    duration: "22s",
  },
  {
    className: "h-72 w-72 blur-[160px] left-[30%] bottom-[5%]",
    animName: "glow-orb-drift-3",
    duration: "15s",
  },
  {
    className: "h-64 w-64 blur-[130px] right-[20%] top-[5%]",
    animName: "glow-orb-drift-4",
    duration: "25s",
  },
] as const;

const KEYFRAMES = `
@keyframes glow-orb-drift-1 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  25% { transform: translate(30px, 20px) scale(1.05); }
  50% { transform: translate(-10px, 40px) scale(0.95); }
  75% { transform: translate(20px, -15px) scale(1.02); }
}
@keyframes glow-orb-drift-2 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  25% { transform: translate(-25px, 15px) scale(0.97); }
  50% { transform: translate(15px, -30px) scale(1.04); }
  75% { transform: translate(-20px, -10px) scale(1); }
}
@keyframes glow-orb-drift-3 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33% { transform: translate(20px, -25px) scale(1.06); }
  66% { transform: translate(-15px, 20px) scale(0.96); }
}
@keyframes glow-orb-drift-4 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  30% { transform: translate(-20px, 30px) scale(1.03); }
  60% { transform: translate(25px, -20px) scale(0.98); }
}
`;

export function GlowOrbs({ className }: { className?: string }) {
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
      {!reducedMotion && (
        <style dangerouslySetInnerHTML={{ __html: KEYFRAMES }} />
      )}
      {ORBS.map((orb, i) => (
        <div
          key={i}
          className={cn("absolute rounded-full", orb.className)}
          style={{
            backgroundColor: "oklch(from var(--primary) l c h / 0.06)",
            willChange: "transform",
            ...(reducedMotion
              ? {}
              : {
                  animation: `${orb.animName} ${orb.duration} ease-in-out infinite`,
                }),
          }}
        />
      ))}
    </div>
  );
}
