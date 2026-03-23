"use client";

import { X } from "lucide-react";

export interface FilterChip {
  id: string;
  label: string;
  type: "language" | "source" | "tag" | "collection";
}

interface FilterChipsProps {
  filters: FilterChip[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

const typeColors: Record<FilterChip["type"], string> = {
  language: "var(--chart-4)",
  source: "var(--destructive)",
  tag: "var(--ring)",
  collection: "var(--primary)",
};

export function FilterChips({ filters, onRemove, onClearAll }: FilterChipsProps) {
  if (filters.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-muted-foreground mr-1">Filters:</span>
      {filters.map((filter) => {
        const color = typeColors[filter.type];
        return (
          <span
            key={filter.id}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-all duration-200 hover:shadow-[var(--glow-muted)]"
            style={{
              borderColor: `${color}40`,
              color: color,
              backgroundColor: `${color}10`,
            }}
          >
            <span className="capitalize text-[10px] opacity-60">
              {filter.type}:
            </span>
            {filter.label}
            <button
              onClick={() => onRemove(filter.id)}
              className="ml-0.5 opacity-60 hover:opacity-100 transition-opacity"
              aria-label={`Remove filter ${filter.label}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        );
      })}
      {filters.length > 1 && (
        <button
          onClick={onClearAll}
          className="text-xs text-muted-foreground hover:text-destructive transition-colors ml-1"
        >
          Clear all
        </button>
      )}
    </div>
  );
}
