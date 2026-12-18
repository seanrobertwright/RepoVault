"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "@/shell/navigation";
import { StatsBar } from "@/components/dashboard/stats-bar";
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
import { SearchBar } from "@/components/dashboard/search-bar";
import { FilterChips, type FilterChip } from "@/components/dashboard/filter-chips";
import { ImportButton } from "@/components/dashboard/import-button";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { cn } from "@/lib/utils";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { AddToProjectButton } from "@/components/projects/add-to-project-button";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { sortRepos } from "@/lib/sort-repos";
import { useDashboardStore } from "@/stores/dashboard-store";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/format";
import { Loader2, RefreshCw } from "lucide-react";
import { FollowedUsersSection } from "@/components/user-vault/followed-users-section";
import type { SettingsChange, UserSettings } from "@/generated/api-types";

function parseFiltersFromURL(params: URLSearchParams): FilterChip[] {
  const chips: FilterChip[] = [];
  if (params.get("owned") === "1") chips.push({ id: "source-own", label: "own", type: "source" });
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
  if (filters.some(f => f.type === "source" && f.label === "own")) params.set("owned", "1");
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

function formatAbsoluteDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function DashboardClient({ initialRepos }: { initialRepos: RepoCardData[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isInitialMount = useRef(true);
  const isProgrammaticNav = useRef(false);

  const sortPreference = useDashboardStore((s) => s.sortPreference);
  const setSortPreference = useDashboardStore((s) => s.setSortPreference);
  const isSyncing = useDashboardStore((s) => s.isSyncing);
  const setIsSyncing = useDashboardStore((s) => s.setIsSyncing);
  const syncMessage = useDashboardStore((s) => s.syncMessage);
  const setSyncMessage = useDashboardStore((s) => s.setSyncMessage);
  const lastSyncedAt = useDashboardStore((s) => s.lastSyncedAt);
  const setLastSyncedAt = useDashboardStore((s) => s.setLastSyncedAt);

  const { showToast } = useToast();

  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [trendingRepoCount, setTrendingRepoCount] = useState(10);
  const [forkThreshold, setForkThreshold] = useState(10);
  const [filters, setFilters] = useState<FilterChip[]>(() => parseFiltersFromURL(searchParams));
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const [checkedRepoIds, setCheckedRepoIds] = useState<Set<string>>(new Set());
  const [repoProjectMap, setRepoProjectMap] = useState<Record<string, string[]>>({});

  // Fetch project membership for repos
  useEffect(() => {
    fetch("/api/projects?includeArchived=false")
      .then((res) => res.json())
      .then((projects) => {
        const map: Record<string, string[]> = {};
        for (const p of projects) {
          if (p.projectRepos) {
            for (const pr of p.projectRepos) {
              const rid = pr.repo?.id || pr.repoId;
              if (rid) {
                if (!map[rid]) map[rid] = [];
                map[rid].push(p.id);
              }
            }
          }
        }
        setRepoProjectMap(map);
      })
      .catch(() => {});
  }, []);

  // Auto-sync on mount when data is stale
  useEffect(() => {
    let cancelled = false;
    async function checkAndSync() {
      try {
        const res = await fetch("/api/settings/sync");
        if (!res.ok) return;
        const settings: UserSettings = await res.json();

        // Update trendingRepoCount from settings
        if (typeof settings.trendingRepoCount === "number") {
          setTrendingRepoCount(settings.trendingRepoCount);
        }
        if (typeof settings.forkStalenessThreshold === "number") {
          setForkThreshold(settings.forkStalenessThreshold);
        }

        // Skip if interval is "Never" (value 0 or negative)
        if (settings.syncInterval <= 0) return;

        // Update local lastSyncedAt from DB
        if (settings.lastSyncedAt) {
          setLastSyncedAt(settings.lastSyncedAt);
        }

        // Check staleness
        const lastSynced = settings.lastSyncedAt ? new Date(settings.lastSyncedAt).getTime() : 0;
        if (Date.now() - lastSynced < settings.syncInterval) return;

        // Already syncing (e.g., user clicked manual sync)
        if (useDashboardStore.getState().isSyncing) return;

        // Trigger sync
        setIsSyncing(true);

        setSyncMessage("Importing repos & users…");
        await Promise.all([
          fetch("/api/import/owned", { method: "POST" }),
          fetch("/api/import/stars", { method: "POST" }),
          fetch("/api/import/forks", { method: "POST" }),
          fetch("/api/import/following", { method: "POST" }),
        ]);
        if (cancelled) return;
        setSyncMessage("Importing releases…");
        await fetch("/api/import/releases", { method: "POST" });
        if (cancelled) return;

        const now = new Date().toISOString();
        await fetch("/api/settings/sync", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lastSyncedAt: now } satisfies SettingsChange),
        });
        setLastSyncedAt(now);
        router.refresh();
      } catch (err) {
        if (!cancelled) {
          try {
            showToast({ type: "warning", message: "Sync failed, showing cached data" });
          } catch {
            console.error("Sync failed:", err);
          }
        }
      } finally {
        if (!cancelled) setIsSyncing(false);
      }
    }
    checkAndSync();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleRepoCheck = useCallback((repoId: string) => {
    setCheckedRepoIds((prev) => {
      const next = new Set(prev);
      if (next.has(repoId)) next.delete(repoId);
      else next.add(repoId);
      return next;
    });
  }, []);

  const handleResync = useCallback(async () => {
    if (useDashboardStore.getState().isSyncing) return;
    setIsSyncing(true);
    try {
      setSyncMessage("Importing repos & users…");
      await Promise.all([
        fetch("/api/import/owned", { method: "POST" }),
        fetch("/api/import/stars", { method: "POST" }),
        fetch("/api/import/forks", { method: "POST" }),
        fetch("/api/import/following", { method: "POST" }),
      ]);
      setSyncMessage("Importing releases…");
      await fetch("/api/import/releases", { method: "POST" });

      const now = new Date().toISOString();
      await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastSyncedAt: now } satisfies SettingsChange),
      });
      setLastSyncedAt(now);
      router.refresh();
    } catch (err) {
      try {
        showToast({ type: "warning", message: "Sync failed, showing cached data" });
      } catch {
        console.error("Re-sync failed:", err);
      }
    } finally {
      setIsSyncing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    // Repos with source "both" match starred or forked filters (but not "own")
    // "own" filter excludes forks — only repos the user created (not forked)
    if (sourceFilters.length > 0) {
      result = result.filter((r) =>
        sourceFilters.some(
          (f) =>
            (f.label === "own" ? r.source === "own" && !r.isFork : false) ||
            (f.label === "fork" ? r.isFork : false) ||
            (f.label !== "own" && f.label !== "fork" && r.source.toLowerCase() === f.label.toLowerCase()) ||
            (r.source === "both" && f.label === "star")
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

  const sortedRepos = useMemo(
    () => sortRepos(filteredRepos, sortPreference),
    [filteredRepos, sortPreference]
  );

  // Compute stats from all repos (not filtered), accounting for dedup
  const stats = useMemo(() => {
    const languages = new Set(
      dedupedRepos.map((r) => r.language).filter(Boolean)
    );
    return {
      totalRepos: dedupedRepos.length,
      ownedCount: dedupedRepos.filter((r) => r.source === "own" && !r.isFork).length,
      starredCount: dedupedRepos.filter((r) => r.source === "star" || r.source === "both").length,
      forkedCount: dedupedRepos.filter((r) => r.isFork).length,
      languageCount: languages.size,
      forksBehindCount: dedupedRepos.filter((r) => r.isFork && r.behindBy != null && r.behindBy > 0).length,
      totalForksChecked: dedupedRepos.filter((r) => r.isFork).length,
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

  const activeFilters = useMemo(() => ({
    owned: filters.some(f => f.type === "source" && f.label === "own"),
    starred: filters.some(f => f.type === "source" && f.label === "star"),
    forked: filters.some(f => f.type === "source" && f.label === "fork"),
    language: filters.find(f => f.type === "language")?.label || null,
  }), [filters]);

  const handleToggleOwned = useCallback(() => {
    setFilters(prev => {
      const existing = prev.find(f => f.type === "source" && f.label === "own");
      if (existing) {
        return prev.filter(f => f.id !== existing.id);
      }
      return [...prev, { id: "source-own", label: "own", type: "source" as const }];
    });
  }, []);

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
          <h1 className="text-2xl font-semibold text-foreground tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Your repository vault at a glance
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-3">
            {isSyncing && (
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {syncMessage || "Syncing…"}
              </span>
            )}
            <ImportButton />
          </div>
          {lastSyncedAt && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span suppressHydrationWarning>Last synced: {timeAgo(new Date(lastSyncedAt))}</span>
              <button
                onClick={handleResync}
                disabled={isSyncing}
                className="p-0.5 rounded hover:bg-muted/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Re-sync now"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`} />
              </button>
              <span suppressHydrationWarning className="text-muted-foreground/60">{formatAbsoluteDate(lastSyncedAt)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Summary strip (display-only) */}
      <StatsBar
        {...stats}
        trendingRepoCount={trendingRepoCount}
        forksBehindCount={stats.forksBehindCount}
        totalForksChecked={stats.totalForksChecked}
      />

      {/* Search + Source toggles + Language + Sort + Active filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[12rem] flex-1">
            <SearchBar value={search} onChange={setSearch} />
          </div>
          {/* Source filters (relocated from the stat cards, neutral affordances) */}
          <div className="flex items-center gap-2">
            {([
              { key: "owned", label: "Owned", active: activeFilters.owned, onClick: handleToggleOwned },
              { key: "starred", label: "Starred", active: activeFilters.starred, onClick: handleToggleStarred },
              { key: "forked", label: "Forked", active: activeFilters.forked, onClick: handleToggleForked },
            ] as const).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={t.onClick}
                aria-pressed={t.active}
                className={cn(
                  "rounded border px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest transition-colors",
                  t.active
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-primary/30 bg-card/80 text-foreground/60 hover:border-primary/50 hover:text-primary"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          {/* Language filter (relocated from the stat strip) */}
          <DropdownSelect
            options={[
              { value: "", label: "All languages" },
              ...languages.map((lang) => ({
                value: lang.name,
                label: `${lang.name} (${lang.count})`,
              })),
            ]}
            value={activeFilters.language || ""}
            onChange={(v) => handleLanguageChange(v || null)}
            placeholder="All languages"
            align="right"
          />
          <SortDropdown value={sortPreference} onChange={setSortPreference} />
        </div>
        <FilterChips
          filters={filters}
          onRemove={handleRemoveFilter}
          onClearAll={handleClearAll}
        />
      </div>

      {/* Repo Grid or Empty State */}
      {sortedRepos.length === 0 && (filters.length > 0 || search) ? (
        <div className="text-center py-12">
          <p className="text-lg font-bold text-foreground">
            {activeFilters.owned && filters.length === 1 && !search
              ? "You don't own any repos yet."
              : "No repos match these filters"}
          </p>
          <p className="text-sm text-muted-foreground mt-2">
            {activeFilters.owned && filters.length === 1 && !search
              ? "Import your owned repositories to see them here."
              : "Try removing a filter to see more results."}
          </p>
        </div>
      ) : (
        <div className="relative">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedRepos.map((repo) => (
              <div key={repo.id} className="relative group/card h-full">
                {/* Checkbox for bulk selection */}
                <div className="absolute top-2 left-2 z-20">
                  <input
                    type="checkbox"
                    checked={checkedRepoIds.has(repo.id)}
                    onChange={() => toggleRepoCheck(repo.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="w-4 h-4 rounded border-ring/40 bg-background text-ring focus:ring-ring/30 cursor-pointer opacity-0 group-hover/card:opacity-100 transition-opacity"
                    style={checkedRepoIds.has(repo.id) ? { opacity: 1 } : undefined}
                  />
                </div>
                {/* Add to Project button */}
                <div className="absolute top-2 right-2 z-20 opacity-0 group-hover/card:opacity-100 transition-opacity" style={checkedRepoIds.size > 0 ? { opacity: 0 } : undefined}>
                  <AddToProjectButton
                    repoId={repo.id}
                    repoFullName={repo.fullName}
                    existingProjectIds={repoProjectMap[repo.id] || []}
                    variant="icon"
                  />
                </div>
                <DraggableRepoCard repo={{ ...repo, forkStalenessThreshold: repo.isFork ? forkThreshold : undefined }} source="dashboard" onViewerOpen={handleViewerOpen} />
              </div>
            ))}
          </div>

          {/* Bulk action bar */}
          {checkedRepoIds.size > 0 && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-5 py-3 bg-card/95 backdrop-blur-sm border border-ring/40 rounded-xl shadow-[var(--glow)]">
              <span className="text-sm text-foreground font-medium">
                {checkedRepoIds.size} selected
              </span>
              <AddToProjectButton
                repoId=""
                bulkRepoIds={Array.from(checkedRepoIds)}
                variant="button"
                onAdded={() => setCheckedRepoIds(new Set())}
              />
              <button
                onClick={() => setCheckedRepoIds(new Set())}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {/* User Vault - Following Section */}
      <FollowedUsersSection onViewerOpen={handleViewerOpen} />

      {/* Repo Viewer Pane */}
      {selectedRepo && (
        <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />
      )}
    </div>
  );
}
