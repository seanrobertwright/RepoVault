"use client";

import { useState, useCallback, KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SearchBar({
  value,
  onChange,
  placeholder = "Search repositories...",
}: SearchBarProps) {
  const [focused, setFocused] = useState(false);
  const router = useRouter();

  const handleClear = useCallback(() => {
    onChange("");
  }, [onChange]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && value.trim()) {
        router.push(`/search?q=${encodeURIComponent(value.trim())}`);
      }
    },
    [value, router]
  );

  return (
    <div
      className={`relative flex items-center gap-2 bg-card border rounded-xl px-4 py-2.5 transition-all duration-300 ${
        focused
          ? "border-primary/50 shadow-[var(--glow-muted)]"
          : "border-destructive/20 hover:border-destructive/40"
      }`}
    >
      <Search
        className={`w-4 h-4 shrink-0 transition-colors ${
          focused ? "text-primary" : "text-muted-foreground"
        }`}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        className="flex-1 bg-transparent text-sm text-foreground placeholder-muted-foreground/60 outline-none"
      />
      {value.length > 0 && (
        <button
          onClick={handleClear}
          className="text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Clear search"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      {focused && value.trim() && (
        <kbd className="text-xs text-muted-foreground/60 bg-background px-1.5 py-0.5 rounded border border-border">
          Enter
        </kbd>
      )}
    </div>
  );
}
