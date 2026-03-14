"use client";

import { useState, useMemo, useCallback } from "react";
import { StatsBar } from "@/components/dashboard/stats-bar";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import { FilterChips, type FilterChip } from "@/components/dashboard/filter-chips";
import { ImportButton } from "@/components/dashboard/import-button";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

export function DashboardClient({ initialRepos }: { initialRepos: RepoCardData[] }) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<FilterChip[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);

  const handleRepoClick = useCallback((repo: RepoCardData) => {
    setSelectedRepo(repo);
  }, []);

  const handleCloseViewer = useCallback(() => {
    setSelectedRepo(null);
  }, []);

  const filteredRepos = useMemo(() => {
    let result = initialRepos;

    // Search filter
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.owner.toLowerCase().includes(q) ||
          r.description?.toLowerCase().includes(q) ||
          r.language?.toLowerCase().includes(q)
      );
    }

    // Active filters
    for (const filter of filters) {
      if (filter.type === "language") {
        result = result.filter(
          (r) => r.language?.toLowerCase() === filter.label.toLowerCase()
        );
      } else if (filter.type === "source") {
        result = result.filter(
          (r) => r.source.toLowerCase() === filter.label.toLowerCase()
        );
      } else if (filter.type === "tag") {
        result = result.filter((r) =>
          r.tags?.some(
            (t) => t.name.toLowerCase() === filter.label.toLowerCase()
          )
        );
      }
    }

    return result;
  }, [search, filters, initialRepos]);

  // Compute stats from all repos (not filtered)
  const stats = useMemo(() => {
    const languages = new Set(
      initialRepos.map((r) => r.language).filter(Boolean)
    );
    return {
      totalRepos: initialRepos.length,
      starredCount: initialRepos.filter((r) => r.source === "star").length,
      forkedCount: initialRepos.filter((r) => r.source === "fork").length,
      languageCount: languages.size,
    };
  }, [initialRepos]);

  const handleRemoveFilter = (id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id));
  };

  const handleClearAll = () => {
    setFilters([]);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page header border container */}
      <div className="flex items-start justify-between">
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
          >
            Dashboard
          </h1>
          <p className="text-sm text-[#8888aa] mt-1">
            Your repository vault at a glance
          </p>
        </div>
        <ImportButton />
      </div>

      {/* Stats */}
      <StatsBar {...stats} />

      {/* Search + Filters */}
      <div className="flex flex-col gap-3">
        <SearchBar value={search} onChange={setSearch} />
        <FilterChips
          filters={filters}
          onRemove={handleRemoveFilter}
          onClearAll={handleClearAll}
        />
      </div>

      {/* Repo Grid */}
      <RepoGrid repos={filteredRepos} onRepoClick={handleRepoClick} />

      {/* GitHub Viewer Pane */}
      {selectedRepo && (
        <GitHubViewerPane
          key={selectedRepo.id}
          repo={selectedRepo}
          onClose={handleCloseViewer}
        />
      )}
    </div>
  );
}
