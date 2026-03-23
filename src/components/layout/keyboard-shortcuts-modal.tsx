"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], description: "Open command palette" },
  { keys: ["?"], description: "Show this help" },
  { keys: ["/"], description: "Focus search bar" },
  { keys: ["g", "d"], description: "Go to dashboard" },
  { keys: ["g", "t"], description: "Go to trending" },
  { keys: ["g", "s"], description: "Go to scout" },
  { keys: ["Esc"], description: "Close overlay / modal" },
];

export function KeyboardShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function handler() { setOpen((prev) => !prev); }
    document.addEventListener("toggle-shortcuts-modal", handler);
    return () => document.removeEventListener("toggle-shortcuts-modal", handler);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton>
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {SHORTCUTS.map((s) => (
            <div key={s.description} className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{s.description}</span>
              <div className="flex gap-1">
                {s.keys.map((key) => (
                  <kbd key={key} className="px-2 py-0.5 text-xs bg-muted border border-border rounded text-foreground font-mono">
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
