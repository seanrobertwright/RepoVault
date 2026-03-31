"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export const THEME_STORAGE_KEY = "thegridcn-theme";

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
  defaultTheme = "tron",
}: {
  children: ReactNode;
  defaultTheme?: ThemeId;
}) {
  const [theme, setThemeState] = useState<ThemeId>(defaultTheme);

  // Sync from localStorage on mount (client-side only)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
      if (stored && THEMES.some((t) => t.id === stored)) {
        setThemeState(stored);
        document.documentElement.dataset.theme = stored;
      } else {
        document.documentElement.dataset.theme = defaultTheme;
      }
    } catch {
      document.documentElement.dataset.theme = defaultTheme;
    }
  }, [defaultTheme]);

  const setTheme = useCallback((newTheme: ThemeId) => {
    setThemeState(newTheme);
    document.documentElement.dataset.theme = newTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, newTheme);
    } catch {
      // localStorage unavailable -- ignore
    }
  }, []);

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
