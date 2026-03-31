"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export const GLOW_STORAGE_KEY = "thegridcn-glow";

export const GLOW_LEVELS = [
  { id: "off", label: "Off" },
  { id: "light", label: "Light" },
  { id: "medium", label: "Medium" },
  { id: "heavy", label: "Heavy" },
] as const;

export type GlowLevel = (typeof GLOW_LEVELS)[number]["id"];

interface GlowContextValue {
  glowLevel: GlowLevel;
  setGlowLevel: (level: GlowLevel) => void;
  glowLevels: typeof GLOW_LEVELS;
}

const GlowContext = createContext<GlowContextValue | undefined>(undefined);

const validLevelIds = GLOW_LEVELS.map((l) => l.id) as readonly string[];

function isValidGlowLevel(value: string): value is GlowLevel {
  return validLevelIds.includes(value);
}

export function GlowProvider({
  children,
  defaultLevel = "medium",
}: {
  children: ReactNode;
  defaultLevel?: GlowLevel;
}) {
  const [glowLevel, setGlowLevelState] = useState<GlowLevel>(defaultLevel);

  // Sync from localStorage on mount, seed from DB if no localStorage value
  useEffect(() => {
    try {
      const stored = localStorage.getItem(GLOW_STORAGE_KEY);
      if (stored && isValidGlowLevel(stored)) {
        setGlowLevelState(stored);
        document.documentElement.dataset.glow = stored;
      } else if (stored === null) {
        // No localStorage value — new device, seed from DB
        document.documentElement.dataset.glow = defaultLevel;
        fetch("/api/settings/sync")
          .then((r) => r.json())
          .then((data) => {
            const dbLevel = data?.glowLevel;
            if (typeof dbLevel === "string" && isValidGlowLevel(dbLevel)) {
              localStorage.setItem(GLOW_STORAGE_KEY, dbLevel);
              setGlowLevelState(dbLevel);
              document.documentElement.dataset.glow = dbLevel;
            }
          })
          .catch(() => {});
      } else {
        document.documentElement.dataset.glow = defaultLevel;
      }
    } catch {
      document.documentElement.dataset.glow = defaultLevel;
    }
  }, [defaultLevel]);

  const setGlowLevel = useCallback((level: GlowLevel) => {
    setGlowLevelState(level);
    document.documentElement.dataset.glow = level;
    try {
      localStorage.setItem(GLOW_STORAGE_KEY, level);
    } catch {
      // localStorage unavailable -- ignore
    }
    // Fire-and-forget sync to DB
    fetch("/api/settings/sync", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ glowLevel: level }),
    }).catch(() => {});
  }, []);

  return (
    <GlowContext.Provider
      value={{ glowLevel, setGlowLevel, glowLevels: GLOW_LEVELS }}
    >
      {children}
    </GlowContext.Provider>
  );
}

export function useGlow() {
  const context = useContext(GlowContext);
  if (!context) {
    throw new Error("useGlow must be used within a GlowProvider");
  }
  return context;
}
