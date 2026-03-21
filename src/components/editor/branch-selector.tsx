"use client";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, GitBranch, Search } from "lucide-react";
import { useBranches } from "@/hooks/use-pr";

interface BranchSelectorProps {
  owner: string;
  repo: string;
  currentBranch: string;
  filePath?: string;
  viewType?: "blob" | "tree";
}

export function BranchSelector({
  owner, repo, currentBranch, filePath, viewType = "blob",
}: BranchSelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();
  const { data: branchData } = useBranches(owner, repo);
  const branches = branchData?.branches ?? [];

  const filtered = useMemo(
    () => branches.filter((b: { name: string }) =>
      b.name.toLowerCase().includes(search.toLowerCase())
    ),
    [branches, search]
  );

  const handleSelect = (branchName: string) => {
    setOpen(false);
    setSearch("");
    const pathPart = filePath ? `/${filePath}` : "";
    router.push(`/${owner}/${repo}/${viewType}/${branchName}${pathPart}`);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 bg-[#16162a] border border-[#2a2a3a] rounded-md text-sm hover:border-[#00f0ff]/30 transition-colors"
      >
        <GitBranch className="w-3.5 h-3.5 text-[#00f0ff]" />
        <span className="text-[#00f0ff] font-mono text-xs">{currentBranch}</span>
        <ChevronDown className="w-3 h-3 text-[#8888aa]" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-[#16162a] border border-[#2a2a3a] rounded-md shadow-lg shadow-black/50 overflow-hidden">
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
            {filtered.map((branch: { name: string; protected?: boolean }) => (
              <button
                key={branch.name}
                type="button"
                onClick={() => handleSelect(branch.name)}
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-[#00f0ff]/5 ${
                  branch.name === currentBranch
                    ? "bg-[#00f0ff]/10 text-[#00f0ff]"
                    : "text-[#e0e0ff]"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate font-mono text-xs">{branch.name}</span>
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
