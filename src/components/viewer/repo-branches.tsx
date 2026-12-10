import { GitBranch, Shield, Star } from "lucide-react";

/** The props of a repo's branch list, which `GET /api/pages/viewer/branches` returns. */
export interface RepoBranchesPageData {
  branches: { name: string; isDefault: boolean; isProtected: boolean }[];
}

export function RepoBranches({ branches }: RepoBranchesPageData) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-neon-cyan" />
          Branches
        </h1>
        <span className="text-sm text-foreground-muted">
          {branches.length} branch{branches.length !== 1 ? "es" : ""}
        </span>
      </div>

      <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
        {branches.map((branch, i) => (
          <div
            key={branch.name}
            className={`flex items-center justify-between px-4 py-3 hover:bg-[var(--background-secondary)] transition-colors ${
              i !== branches.length - 1 ? "border-b border-[var(--border-color)]" : ""
            }`}
          >
            <div className="flex items-center gap-3">
              <GitBranch className="w-4 h-4 text-neon-cyan" />
              <span className="font-mono text-sm text-foreground">{branch.name}</span>
              {branch.isDefault && (
                <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neon-green/10 border border-neon-green/30 text-neon-green">
                  <Star className="w-3 h-3" />
                  default
                </span>
              )}
              {branch.isProtected && (
                <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neon-orange/10 border border-neon-orange/30 text-neon-orange">
                  <Shield className="w-3 h-3" />
                  protected
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {branches.length === 0 && (
        <div className="text-center py-16 text-foreground-muted">
          No branches found
        </div>
      )}
    </div>
  );
}
