"use client";
import { useState, useMemo } from "react";
import { useRouter } from "@/shell/navigation";
import { ChevronDown, GitBranch, Search } from "lucide-react";
import { useBranches } from "@/hooks/use-pr";
import { focusOnMount } from "@/lib/a11y";
import { codeHref } from "@/lib/repo-code-address";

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
  const branches = useMemo(() => branchData?.items ?? [], [branchData]);

  const filtered = useMemo(
    () => branches.filter((b: { name: string }) =>
      b.name.toLowerCase().includes(search.toLowerCase())
    ),
    [branches, search]
  );

  const handleSelect = (branchName: string) => {
    setOpen(false);
    setSearch("");
    router.push(codeHref(viewType, { owner, repo, branch: branchName, path: filePath }));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 bg-card border border-border rounded-md text-sm hover:border-primary/30 transition-colors"
      >
        <GitBranch className="w-3.5 h-3.5 text-primary" />
        <span className="text-primary font-mono text-xs">{currentBranch}</span>
        <ChevronDown className="w-3 h-3 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-card border border-border rounded-md shadow-lg shadow-black/50 overflow-hidden">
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
            {filtered.map((branch: { name: string; protected?: boolean }) => (
              <button
                key={branch.name}
                type="button"
                onClick={() => handleSelect(branch.name)}
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-primary/5 ${
                  branch.name === currentBranch
                    ? "bg-primary/10 text-primary"
                    : "text-foreground"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate font-mono text-xs">{branch.name}</span>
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
