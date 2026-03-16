"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { StatsBar } from "@/components/dashboard/stats-bar";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import { FilterChips, type FilterChip } from "@/components/dashboard/filter-chips";
import { ImportButton } from "@/components/dashboard/import-button";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

function parseFiltersFromURL(params: URLSearchParams): FilterChip[] {
  const chips: FilterChip[] = [];
  if (params.get("starred") === "1") chips.push({ id: "source-star", label: "star", type: "source" });
  if (params.get("forked") === "1") chips.push({ id: "source-fork", label: "fork", type: "source" });
  const lang = params.get("language");
  if (lang) chips.push({ id: `language-${lang}`, label: lang, type: "language" });
  const tags = params.get("tags");
  if (tags) {
    tags.split(",").filter(Boolean).forEach(t => {
      chips.push({ id: `tag-${t}`, label: t, type: "tag" });
    });
  }
  return chips;
}

function serializeFiltersToURL(filters: FilterChip[], search: string, pathname: string): string {
  const params = new URLSearchParams();
  if (filters.some(f => f.type === "source" && f.label === "star")) params.set("starred", "1");
  if (filters.some(f => f.type === "source" && f.label === "fork")) params.set("forked", "1");
  const lang = filters.find(f => f.type === "language");
  if (lang) params.set("language", lang.label);
  const tagValues = filters.filter(f => f.type === "tag").map(f => f.label);
  if (tagValues.length) params.set("tags", tagValues.join(","));
  if (search.trim()) params.set("q", search.trim());
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function deduplicateRepos(repos: RepoCardData[]): RepoCardData[] {
  const byFullName = new Map<string, RepoCardData>();
  for (const repo of repos) {
    const existing = byFullName.get(repo.fullName);
    if (existing) {
      // Merge: mark as "both" source, keep higher star/fork counts
      existing.source = "both";
      existing.stargazersCount = Math.max(existing.stargazersCount, repo.stargazersCount);
      existing.forksCount = Math.max(existing.forksCount, repo.forksCount);
      // Merge tags from both entries
      if (repo.tags) {
        const existingTagIds = new Set(existing.tags?.map(t => t.id) || []);
        const newTags = repo.tags.filter(t => !existingTagIds.has(t.id));
        existing.tags = [...(existing.tags || []), ...newTags];
      }
    } else {
      byFullName.set(repo.fullName, { ...repo });
    }
  }
  return Array.from(byFullName.values());
}

export function DashboardClient({ initialRepos }: { initialRepos: RepoCardData[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isInitialMount = useRef(true);
  const isProgrammaticNav = useRef(false);

  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [filters, setFilters] = useState<FilterChip[]>(() => parseFiltersFromURL(searchParams));
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);

  const handleViewerOpen = useCallback((repo: RepoCardData) => {
    setSelectedRepo(repo);
  }, []);

  const handleViewerClose = useCallback(() => {
    setSelectedRepo(null);
  }, []);

  const dedupedRepos = useMemo(() => deduplicateRepos(initialRepos), [initialRepos]);

  const filteredRepos = useMemo(() => {
    let result = dedupedRepos;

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
    // Repos with source "both" match either starred or forked filters
    if (sourceFilters.length > 0) {
      result = result.filter((r) =>
        sourceFilters.some(
          (f) => r.source.toLowerCase() === f.label.toLowerCase() || r.source === "both"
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
  }, [search, filters, dedupedRepos]);

  // Compute stats from all repos (not filtered), accounting for dedup
  const stats = useMemo(() => {
    const languages = new Set(
      dedupedRepos.map((r) => r.language).filter(Boolean)
    );
    return {
      totalRepos: dedupedRepos.length,
      starredCount: dedupedRepos.filter((r) => r.source === "star" || r.source === "both").length,
      forkedCount: dedupedRepos.filter((r) => r.source === "fork" || r.source === "both").length,
      languageCount: languages.size,
    };
  }, [dedupedRepos]);

  // Compute language list from all repos (not filtered) for stable dropdown
  const languages = useMemo(() => {
    const langMap = new Map<string, number>();
    for (const repo of dedupedRepos) {
      if (repo.language) {
        langMap.set(repo.language, (langMap.get(repo.language) || 0) + 1);
      }
    }
    return Array.from(langMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [dedupedRepos]);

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

  // Sync URL → state on browser back/forward navigation
  useEffect(() => {
    if (isProgrammaticNav.current) {
      isProgrammaticNav.current = false;
      return;
    }
    setFilters(parseFiltersFromURL(searchParams));
    setSearch(searchParams.get("q") || "");
  }, [searchParams]);

  // Sync filters and search to URL query params (push history entry on each change)
  useEffect(() => {
    // Skip the initial mount to avoid pushing the URL we just read from
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    isProgrammaticNav.current = true;
    const url = serializeFiltersToURL(filters, search, pathname);
    router.push(url, { scroll: false });
  }, [filters, search, pathname, router]);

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

      {/* Repo Grid or Empty State */}
      {filteredRepos.length === 0 && (filters.length > 0 || search) ? (
        <div className="text-center py-12">
          <p className="text-lg font-bold text-[#e0e0ff]">No repos match these filters</p>
          <p className="text-sm text-[#8888aa] mt-2">Try removing a filter to see more results.</p>
        </div>
      ) : (
        <RepoGrid repos={filteredRepos} onViewerOpen={handleViewerOpen} />
      )}

      {/* Repo Viewer Pane */}
      {selectedRepo && (
        <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />
      )}
    </div>
  );
}
