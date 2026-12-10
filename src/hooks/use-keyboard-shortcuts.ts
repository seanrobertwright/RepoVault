"use client";
import { useEffect, useCallback, useRef } from "react";
import { useRouter } from "@/shell/navigation";

export function useKeyboardShortcuts(onPaletteToggle: () => void) {
  const router = useRouter();
  const pendingChord = useRef<string | null>(null);
  const chordTimeout = useRef<NodeJS.Timeout | null>(null);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.contentEditable === "true") {
      if (e.key === "Escape") { target.blur(); return; }
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault(); onPaletteToggle(); return;
    }
    if (e.key === "?" && !e.metaKey && !e.ctrlKey) {
      e.preventDefault(); document.dispatchEvent(new CustomEvent("toggle-shortcuts-modal")); return;
    }
    if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const searchBar = document.querySelector<HTMLInputElement>("[data-search-bar]");
      if (searchBar) {
        searchBar.focus();
      } else {
        onPaletteToggle();
      }
      return;
    }
    if (e.key === "Escape") {
      document.dispatchEvent(new CustomEvent("close-overlay")); return;
    }

    if (e.key === "g" && !e.metaKey && !e.ctrlKey) {
      pendingChord.current = "g";
      if (chordTimeout.current) clearTimeout(chordTimeout.current);
      chordTimeout.current = setTimeout(() => { pendingChord.current = null; }, 500);
      return;
    }
    if (pendingChord.current === "g") {
      pendingChord.current = null;
      if (chordTimeout.current) clearTimeout(chordTimeout.current);
      const chords: Record<string, () => void> = {
        d: () => router.push("/"), t: () => router.push("/trending"), s: () => router.push("/scout"),
      };
      if (chords[e.key]) { e.preventDefault(); chords[e.key](); }
    }
  }, [onPaletteToggle, router]);

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}
