"use client";

import { Search } from "lucide-react";

export function SearchBar() {
  function handleClick() {
    const event = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
    });
    document.dispatchEvent(event);
  }

  return (
    <button
      onClick={handleClick}
      className="flex items-center gap-2 px-3 py-1.5 bg-background border border-border rounded-lg text-sm text-muted-foreground/60 hover:border-primary/30 transition-colors w-64"
    >
      <Search size={14} />
      <span className="flex-1 text-left">Search or jump to...</span>
      <kbd className="text-xs bg-card px-1.5 py-0.5 rounded border border-border">
        /
      </kbd>
    </button>
  );
}
