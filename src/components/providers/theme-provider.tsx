"use client";

import {
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { useAppearance } from "@/hooks/use-appearance";
import { DEFAULT_THEME, THEME_STORAGE_KEY } from "@/lib/appearance";

export const THEMES = [
  { id: "tron", label: "Tron", color: "oklch(0.75 0.18 195)" },
  { id: "ares", label: "Ares", color: "oklch(0.6 0.25 25)" },
  { id: "clu", label: "Clu", color: "oklch(0.75 0.17 55)" },
  { id: "athena", label: "Athena", color: "oklch(0.8 0.15 85)" },
  { id: "aphrodite", label: "Aphrodite", color: "oklch(0.7 0.2 350)" },
  { id: "poseidon", label: "Poseidon", color: "oklch(0.65 0.2 260)" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  themes: typeof THEMES;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
}: {
  children: ReactNode;
  defaultTheme?: ThemeId;
}) {
  const [theme, setTheme] = useAppearance({
    attribute: "theme",
    storageKey: THEME_STORAGE_KEY,
    options: THEMES,
    fallback: defaultTheme,
  });

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
