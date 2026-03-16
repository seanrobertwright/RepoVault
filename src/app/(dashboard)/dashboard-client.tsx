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

  const handleViewerOpen = useCallback((repo: RepoCardData) => {
    setSelectedRepo(repo);
  }, []);

  const handleViewerClose = useCallback(() => {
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

    // Group filters by type
    const sourceFilters = filters.filter((f) => f.type === "source");
    const languageFilters = filters.filter((f) => f.type === "language");
    const tagFilters = filters.filter((f) => f.type === "tag");

    // Apply source filters as OR (union): repo matches ANY active source
    if (sourceFilters.length > 0) {
      result = result.filter((r) =>
        sourceFilters.some(
          (f) => r.source.toLowerCase() === f.label.toLowerCase()
        )
      );
    }

    // Apply language filters as OR (union): repo matches ANY active language
    if (languageFilters.length > 0) {
      result = result.filter((r) =>
        languageFilters.some(
          (f) => r.language?.toLowerCase() === f.label.toLowerCase()
        )
      );
    }

    // Apply tag filters as AND: repo must have ALL active tags
    for (const filter of tagFilters) {
      result = result.filter((r) =>
        r.tags?.some(
          (t) => t.name.toLowerCase() === filter.label.toLowerCase()
        )
      );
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

  // Compute language list from all repos (not filtered) for stable dropdown
  const languages = useMemo(() => {
    const langMap = new Map<string, number>();
    for (const repo of initialRepos) {
      if (repo.language) {
        langMap.set(repo.language, (langMap.get(repo.language) || 0) + 1);
      }
    }
    return Array.from(langMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [initialRepos]);

  // Derive active filter state from filters array
  const activeFilters = useMemo(() => ({
    starred: filters.some(f => f.type === "source" && f.label === "star"),
    forked: filters.some(f => f.type === "source" && f.label === "fork"),
    language: filters.find(f => f.type === "language")?.label || null,
  }), [filters]);

  const handleToggleStarred = useCallback(() => {
    setFilters(prev => {
      const existing = prev.find(f => f.type === "source" && f.label === "star");
      if (existing) {
        return prev.filter(f => f.id !== existing.id);
      }
      return [...prev, { id: "source-star", label: "star", type: "source" as const }];
    });
  }, []);

  const handleToggleForked = useCallback(() => {
    setFilters(prev => {
      const existing = prev.find(f => f.type === "source" && f.label === "fork");
      if (existing) {
        return prev.filter(f => f.id !== existing.id);
      }
      return [...prev, { id: "source-fork", label: "fork", type: "source" as const }];
    });
  }, []);

  const handleLanguageChange = useCallback((language: string | null) => {
    setFilters(prev => {
      // Remove any existing language filter
      const withoutLang = prev.filter(f => f.type !== "language");
      if (language) {
        return [...withoutLang, { id: `language-${language}`, label: language, type: "language" as const }];
      }
      return withoutLang;
    });
  }, []);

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
      <StatsBar
        {...stats}
        activeFilters={activeFilters}
        onToggleStarred={handleToggleStarred}
        onToggleForked={handleToggleForked}
        onLanguageChange={handleLanguageChange}
        languages={languages}
      />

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
      <RepoGrid repos={filteredRepos} onViewerOpen={handleViewerOpen} />

      {/* Repo Viewer Pane */}
      {selectedRepo && (
        <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />
      )}
    </div>
  );
}
