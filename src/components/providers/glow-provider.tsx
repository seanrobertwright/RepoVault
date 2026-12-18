"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  type ReactNode,
} from "react";
import { useSession } from "@/shell/session";
import { useAppearance } from "@/hooks/use-appearance";
import { DEFAULT_GLOW, GLOW_STORAGE_KEY } from "@/lib/appearance";
import type { SettingsChange, UserSettings } from "@/generated/api-types";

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

function isNewDevice(): boolean {
  try {
    return localStorage.getItem(GLOW_STORAGE_KEY) === null;
  } catch {
    return false;
  }
}

export function GlowProvider({
  children,
  defaultLevel = DEFAULT_GLOW,
}: {
  children: ReactNode;
  defaultLevel?: GlowLevel;
}) {
  const [glowLevel, storeLevel] = useAppearance({
    attribute: "glow",
    storageKey: GLOW_STORAGE_KEY,
    options: GLOW_LEVELS,
    fallback: defaultLevel,
  });

  const { status } = useSession();

  // A device with nothing stored yet takes the level saved in the database.
  useEffect(() => {
    if (status !== "authenticated" || !isNewDevice()) return;
    fetch("/api/settings/sync")
      .then((r): Promise<UserSettings> | null => (r.ok === false ? null : r.json()))
      .then((data) => {
        const dbLevel = data?.glowLevel;
        if (typeof dbLevel === "string" && isValidGlowLevel(dbLevel)) storeLevel(dbLevel);
      })
      .catch(() => {});
  }, [status, storeLevel]);

  const setGlowLevel = useCallback((level: GlowLevel) => {
    storeLevel(level);
    if (status !== "authenticated") return;
    // Fire-and-forget sync to DB
    fetch("/api/settings/sync", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ glowLevel: level } satisfies SettingsChange),
    }).catch(() => {});
  }, [status, storeLevel]);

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
