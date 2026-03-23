"use client";
import { useState, useEffect } from "react";
import { X } from "lucide-react";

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
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/60" onClick={() => setOpen(false)} />
      <div className="relative bg-card border border-border rounded-xl p-6 max-w-md w-full shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-foreground">Keyboard Shortcuts</h2>
          <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          {SHORTCUTS.map((s) => (
            <div key={s.description} className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{s.description}</span>
              <div className="flex gap-1">
                {s.keys.map((key) => (
                  <kbd key={key} className="px-2 py-0.5 text-xs bg-background border border-border rounded text-foreground font-mono">{key}</kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
