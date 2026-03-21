"use client";
import { useState, useMemo } from "react";
import { ChevronDown, GitBranch, Search } from "lucide-react";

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
      <label className="block text-xs text-[#8888aa] mb-1">{label}</label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm hover:border-[#00f0ff]/30"
      >
        <GitBranch className="w-4 h-4 text-[#00f0ff]" />
        <span className="flex-1 text-left truncate">{selected || "Select branch"}</span>
        <ChevronDown className="w-4 h-4 text-[#8888aa]" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-[#16162a] border border-[#2a2a3a] rounded-md shadow-lg max-h-60 overflow-hidden">
          <div className="p-2 border-b border-[#2a2a3a]">
            <div className="flex items-center gap-2 px-2 py-1 bg-[#0a0a14] rounded">
              <Search className="w-3 h-3 text-[#8888aa]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter branches..."
                className="flex-1 bg-transparent text-sm text-[#e0e0ff] outline-none placeholder-[#8888aa]/50"
                autoFocus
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
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-[#00f0ff]/5 ${
                  branch.name === selected ? "bg-[#00f0ff]/10 text-[#00f0ff]" : "text-[#e0e0ff]"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate">{branch.name}</span>
                {branch.name === defaultBranch && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 bg-[#00f0ff]/10 border border-[#00f0ff]/20 text-[#00f0ff] rounded">
                    default
                  </span>
                )}
                {branch.protected && (
                  <span className="text-xs px-1.5 py-0.5 bg-[#ff6e27]/10 border border-[#ff6e27]/20 text-[#ff6e27] rounded">
                    protected
                  </span>
                )}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-sm text-[#8888aa] text-center">
                No branches match
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
