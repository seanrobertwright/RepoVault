"use client";

import { useHydrated } from "@/hooks/use-hydrated";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { type SortOption, SORT_LABELS } from "@/lib/sort-repos";

export { type SortOption, SORT_LABELS };

interface SortDropdownProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function SortDropdown({ value, onChange }: SortDropdownProps) {
  const hydrated = useHydrated();

  const options = (Object.keys(SORT_LABELS) as SortOption[]).map((key) => ({
    value: key,
    label: SORT_LABELS[key],
  }));

  if (!hydrated) {
    return (
      <button className="flex items-center gap-2 rounded border border-primary/30 bg-card/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-foreground/60">
        Sort: {SORT_LABELS[value]}
      </button>
    );
  }

  return (
    <DropdownSelect
      options={options}
      value={value}
      onChange={(v) => onChange(v as SortOption)}
      align="right"
    />
  );
}
