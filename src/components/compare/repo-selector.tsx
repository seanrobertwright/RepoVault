"use client";

import { useState, useMemo } from "react";
import { Search, X, Star, GitFork, Check } from "lucide-react";
import { MAX_COMPARED_REPOS, type CompareRepoData } from "./types";
import { languageColors } from "@/lib/language-colors";

interface RepoSelectorProps {
  allRepos: CompareRepoData[];
  selectedRepoIds: string[];
  onSelectRepo: (repoId: string) => void;
  onRemoveRepo: (repoId: string) => void;
  onClearAll: () => void;
  repoColors: string[];
}

export function RepoSelector({
  allRepos,
  selectedRepoIds,
  onSelectRepo,
  onRemoveRepo,
  onClearAll,
  repoColors,
}: RepoSelectorProps) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const filteredRepos = useMemo(() => {
    if (!search.trim()) return allRepos;
    const q = search.toLowerCase();
    return allRepos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.owner.toLowerCase().includes(q) ||
        r.fullName.toLowerCase().includes(q) ||
        r.language?.toLowerCase().includes(q)
    );
  }, [search, allRepos]);

  const selectedRepos = useMemo(
    () =>
      selectedRepoIds
        .map((id) => allRepos.find((r) => r.id === id))
        .filter(Boolean) as CompareRepoData[],
    [selectedRepoIds, allRepos]
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Selected repos as cards */}
      {selectedRepos.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {selectedRepos.map((repo, idx) => {
            const color = repoColors[idx];
            return (
              <div
                key={repo.id}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card"
                style={{
                  borderColor: `${color}50`,
                  boxShadow: `0 0 10px ${color}20`,
                }}
              >
                <div
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="text-sm font-medium" style={{ color }}>
                  {repo.fullName}
                </span>
                {repo.language && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        languageColors[repo.language] || "var(--muted-foreground)",
                    }}
                  />
                )}
                <button
                  onClick={() => onRemoveRepo(repo.id)}
                  className="p-0.5 rounded hover:bg-destructive/20 transition-colors ml-1"
                >
                  <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                </button>
              </div>
            );
          })}
          {selectedRepos.length > 0 && (
            <button
              onClick={onClearAll}
              className="text-xs text-muted-foreground hover:text-destructive px-2 py-1 transition-colors"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Search / Dropdown */}
      <div className="relative">
        <div
          role="presentation"
          className="flex items-center gap-2 bg-card border border-destructive/20 rounded-xl px-4 py-3 focus-within:border-primary/50 focus-within:shadow-[var(--glow-muted)] transition-all duration-300 cursor-text"
          onClick={() => setIsOpen(true)}
        >
          <Search className="w-4 h-4 text-muted-foreground shrink-0" />
          <input
            type="text"
            placeholder={
              selectedRepoIds.length >= MAX_COMPARED_REPOS
                ? `Maximum ${MAX_COMPARED_REPOS} repos selected`
                : "Search repos to compare..."
            }
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            disabled={selectedRepoIds.length >= MAX_COMPARED_REPOS}
            className="bg-transparent flex-1 text-sm text-foreground placeholder-muted-foreground outline-none disabled:opacity-50"
          />
          <span className="text-xs text-muted-foreground shrink-0">
            {selectedRepoIds.length}/{MAX_COMPARED_REPOS} selected
          </span>
        </div>

        {/* Dropdown */}
        {isOpen && selectedRepoIds.length < MAX_COMPARED_REPOS && (
          <>
            {/* Backdrop to close dropdown */}
            <div
              role="presentation"
              className="fixed inset-0 z-10"
              onClick={() => setIsOpen(false)}
            />
            <div className="absolute top-full left-0 right-0 mt-2 z-20 bg-card border border-destructive/30 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] max-h-64 overflow-y-auto">
              {filteredRepos.length === 0 ? (
                <div className="px-4 py-3 text-sm text-muted-foreground">
                  No repos found
                </div>
              ) : (
                filteredRepos.map((repo) => {
                  const isSelected = selectedRepoIds.includes(repo.id);
                  const selectedIdx = selectedRepoIds.indexOf(repo.id);
                  return (
                    <button
                      key={repo.id}
                      onClick={() => {
                        onSelectRepo(repo.id);
                        setSearch("");
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "bg-primary/5"
                          : "hover:bg-foreground/5"
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground truncate">
                            {repo.fullName}
                          </span>
                          {repo.language && (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{
                                  backgroundColor:
                                    languageColors[repo.language] || "var(--muted-foreground)",
                                }}
                              />
                              {repo.language}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                          <span className="flex items-center gap-1">
                            <Star className="w-3 h-3" />
                            {repo.stargazersCount.toLocaleString()}
                          </span>
                          <span className="flex items-center gap-1">
                            <GitFork className="w-3 h-3" />
                            {repo.forksCount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      {isSelected && (
                        <Check
                          className="w-4 h-4 shrink-0"
                          style={{ color: repoColors[selectedIdx] }}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
