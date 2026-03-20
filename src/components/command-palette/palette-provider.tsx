"use client";
import { useState, useCallback } from "react";
import { CommandPalette } from "./command-palette";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

export function PaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);
  useKeyboardShortcuts(toggle);
  return (
    <>
      {children}
      <CommandPalette open={open} onOpenChange={setOpen} />
    </>
  );
}
