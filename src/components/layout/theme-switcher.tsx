"use client";

import { useTheme, THEMES, type ThemeId } from "@/components/providers/theme-provider";
import { cn } from "@/lib/utils";

/**
 * Compact color-dot theme switcher for sidebar use.
 * Each dot shows the theme's primary color with a ring when active.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          title={t.label}
          aria-label={`Switch to ${t.label} theme`}
          onClick={() => setTheme(t.id)}
          className={cn(
            "size-4 rounded-full transition-all duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            theme === t.id && "ring-2 ring-offset-1 ring-offset-background scale-110"
          )}
          style={{
            backgroundColor: t.color,
            ...(theme === t.id ? { boxShadow: `0 0 8px ${t.color}` } : {}),
          }}
        />
      ))}
    </div>
  );
}

/**
 * Full theme switcher with labels for settings page use.
 */
export function ThemeSwitcherFull({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", className)}>
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => setTheme(t.id)}
          className={cn(
            "flex items-center gap-3 rounded-lg border px-4 py-3 text-sm transition-colors",
            theme === t.id
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
          )}
        >
          <span
            className="size-4 shrink-0 rounded-full"
            style={{
              backgroundColor: t.color,
              ...(theme === t.id ? { boxShadow: `0 0 8px ${t.color}` } : {}),
            }}
          />
          <span className="font-medium">{t.label}</span>
        </button>
      ))}
    </div>
  );
}
