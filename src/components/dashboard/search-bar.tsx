"use client";

import { useState, useCallback } from "react";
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

  const handleClear = useCallback(() => {
    onChange("");
  }, [onChange]);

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
    </div>
  );
}
