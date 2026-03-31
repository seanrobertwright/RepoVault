"use client";

import { useGlow, GLOW_LEVELS } from "@/components/providers/glow-provider";

/**
 * Compact glow level selector for sidebar use.
 * Horizontal row of buttons: Off / Light / Medium / Heavy.
 * Active button glows with the theme's glow color.
 */
export function GlowSelector() {
  const { glowLevel, setGlowLevel } = useGlow();

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
        Glow
      </span>
      <div className="flex gap-1">
        {GLOW_LEVELS.map((level) => {
          const isActive = glowLevel === level.id;
          return (
            <button
              key={level.id}
              type="button"
              onClick={() => setGlowLevel(level.id)}
              className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                isActive
                  ? "border-[color:var(--glow-color)] shadow-[var(--glow)] text-foreground font-semibold"
                  : "border-border/50 bg-transparent text-muted-foreground hover:text-foreground hover:border-border"
              }`}
            >
              {level.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
