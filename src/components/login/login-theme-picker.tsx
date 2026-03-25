"use client";

import { useRef, useState } from "react";
import { useTheme, THEMES } from "@/components/providers/theme-provider";
import { cn } from "@/lib/utils";

export function LoginThemePicker() {
  const { theme, setTheme } = useTheme();
  const [flashName, setFlashName] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleThemeClick(id: (typeof THEMES)[number]["id"], label: string) {
    setTheme(id);

    // Clear any existing timeout before setting a new one
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setFlashName(label);
    timeoutRef.current = setTimeout(() => {
      setFlashName(null);
      timeoutRef.current = null;
    }, 1500);
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {/* Label */}
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
        Theme
      </span>

      {/* Dots */}
      <div className="flex items-center gap-2">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.label}
            aria-label={`Switch to ${t.label} theme`}
            onClick={() => handleThemeClick(t.id, t.label)}
            className={cn(
              "size-5 rounded-full transition-all duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              theme === t.id &&
                "ring-2 ring-offset-1 ring-offset-background scale-110"
            )}
            style={{
              backgroundColor: t.color,
              ...(theme === t.id ? { boxShadow: `0 0 8px ${t.color}` } : {}),
            }}
          />
        ))}
      </div>

      {/* Name flash */}
      <span
        className={cn(
          "h-4 text-[10px] font-medium text-primary transition-opacity duration-300",
          flashName ? "opacity-100" : "opacity-0"
        )}
      >
        {flashName ?? "\u00A0"}
      </span>
    </div>
  );
}
