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
      className={`relative flex items-center gap-2 bg-[#16162a] border rounded-xl px-4 py-2.5 transition-all duration-300 ${
        focused
          ? "border-[#00f0ff]/50 shadow-[0_0_20px_rgba(0,240,255,0.2)]"
          : "border-[#ff2d95]/20 hover:border-[#ff2d95]/40"
      }`}
    >
      <Search
        className={`w-4 h-4 shrink-0 transition-colors ${
          focused ? "text-[#00f0ff]" : "text-[#8888aa]"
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
        className="flex-1 bg-transparent text-sm text-[#e0e0ff] placeholder-[#8888aa]/60 outline-none"
      />
      {value.length > 0 && (
        <button
          onClick={handleClear}
          className="text-[#8888aa] hover:text-[#e0e0ff] transition-colors"
          aria-label="Clear search"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      {focused && value.trim() && (
        <kbd className="text-xs text-[#555570] bg-[#0a0a14] px-1.5 py-0.5 rounded border border-[#2a2a3a]">
          Enter
        </kbd>
      )}
    </div>
  );
}
