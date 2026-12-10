"use client";
import { useState, useMemo } from "react";
import { ChevronDown, GitBranch, Search } from "lucide-react";
import { focusOnMount } from "@/lib/a11y";

interface BranchPickerProps {
  branches: Array<{ name: string; protected?: boolean }>;
  selected: string;
  onSelect: (branch: string) => void;
  label: string;
  defaultBranch?: string;
}

export function BranchPicker({
  branches,
  selected,
  onSelect,
  label,
  defaultBranch,
}: BranchPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(
    () =>
      branches.filter((b) =>
        b.name.toLowerCase().includes(search.toLowerCase())
      ),
    [branches, search]
  );

  return (
    <div className="relative">
      <label className="block text-xs text-muted-foreground mb-1">{label}</label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm hover:border-primary/30"
      >
        <GitBranch className="w-4 h-4 text-primary" />
        <span className="flex-1 text-left truncate">{selected || "Select branch"}</span>
        <ChevronDown className="w-4 h-4 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-card border border-border rounded-md shadow-lg max-h-60 overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="flex items-center gap-2 px-2 py-1 bg-background rounded">
              <Search className="w-3 h-3 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter branches..."
                className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder-muted-foreground/50"
                ref={focusOnMount}
              />
            </div>
          </div>
          <div className="overflow-y-auto max-h-48">
            {filtered.map((branch) => (
              <button
                key={branch.name}
                type="button"
                onClick={() => {
                  onSelect(branch.name);
                  setOpen(false);
                  setSearch("");
                }}
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-primary/5 ${
                  branch.name === selected ? "bg-primary/10 text-primary" : "text-foreground"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate">{branch.name}</span>
                {branch.name === defaultBranch && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 bg-primary/10 border border-primary/20 text-primary rounded">
                    default
                  </span>
                )}
                {branch.protected && (
                  <span className="text-xs px-1.5 py-0.5 bg-destructive/10 border border-destructive/20 text-destructive rounded">
                    protected
                  </span>
                )}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-sm text-muted-foreground text-center">
                No branches match
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
