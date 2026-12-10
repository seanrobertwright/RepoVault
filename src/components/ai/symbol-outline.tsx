"use client";
import { useState } from "react";
import { ChevronRight, ChevronDown, Code, Box, Hash, Type, Variable } from "lucide-react";
import type { CodeSymbol } from "@/lib/code-intelligence/symbol-extractor";

const KIND_ICONS: Record<string, React.ElementType> = {
  function: Code,
  method: Code,
  class: Box,
  interface: Type,
  type: Type,
  variable: Variable,
};

const KIND_COLORS: Record<string, string> = {
  function: "text-blue-400",
  method: "text-blue-300",
  class: "text-yellow-400",
  interface: "text-green-400",
  type: "text-purple-400",
  variable: "text-gray-400",
};

interface SymbolOutlineProps {
  symbols: CodeSymbol[];
  onSymbolClick?: (line: number) => void;
}

export function SymbolOutline({ symbols, onSymbolClick }: SymbolOutlineProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (symbols.length === 0) return null;

  const handleClick = (line: number) => {
    if (onSymbolClick) {
      onSymbolClick(line);
    } else {
      // Update URL hash to scroll to line
      window.location.assign(`#L${line}`);
    }
  };

  return (
    <div className="border border-gray-700 rounded-lg overflow-hidden">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center gap-2 px-3 py-2 bg-gray-800/50 text-sm text-gray-300 hover:bg-gray-800"
      >
        {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        <Hash className="w-4 h-4" />
        Symbols ({symbols.length})
      </button>

      {!collapsed && (
        <div className="max-h-80 overflow-y-auto">
          {symbols.map((sym, i) => {
            const Icon = KIND_ICONS[sym.kind] || Code;
            const color = KIND_COLORS[sym.kind] || "text-gray-400";
            return (
              <button
                key={`${sym.name}-${sym.line}-${i}`}
                onClick={() => handleClick(sym.line)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-800/50 text-left"
              >
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${color}`} />
                <span className="text-gray-300 truncate">{sym.name}</span>
                <span className="text-xs text-gray-600 ml-auto">:{sym.line}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
