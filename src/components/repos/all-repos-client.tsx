"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import type { ReposPage } from "@/generated/api-types";
import { sortRepos } from "@/lib/sort-repos";
import { useDashboardStore } from "@/stores/dashboard-store";
import type { UserSettings } from "@/generated/api-types";

function deduplicateRepos(repos: RepoCardData[]): RepoCardData[] {
  const byFullName = new Map<string, RepoCardData>();
  for (const repo of repos) {
    const existing = byFullName.get(repo.fullName);
    if (existing) {
      existing.source = "both";
      existing.stargazersCount = Math.max(existing.stargazersCount, repo.stargazersCount);
      existing.forksCount = Math.max(existing.forksCount, repo.forksCount);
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

/** The props of the All Repos page, which `GET /api/pages/repos` returns. */
export type AllReposPageData = ReposPage;

export function AllReposClient({ repos }: AllReposPageData) {
  const sortPreference = useDashboardStore((s) => s.sortPreference);
  const setSortPreference = useDashboardStore((s) => s.setSortPreference);

  const [search, setSearch] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const handleViewerOpen = useCallback((repo: RepoCardData) => setSelectedRepo(repo), []);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  const [forkThreshold, setForkThreshold] = useState(10);

  useEffect(() => {
    fetch("/api/settings/sync").then(async (res) => {
      if (res.ok) {
        const data: UserSettings = await res.json();
        setForkThreshold(data.forkStalenessThreshold ?? 10);
      }
    }).catch(() => {});
  }, []);

  const dedupedRepos = useMemo(() => deduplicateRepos(repos), [repos]);

  const filteredRepos = useMemo(() => {
    if (!search.trim()) return dedupedRepos;
    const q = search.toLowerCase();
    return dedupedRepos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.owner.toLowerCase().includes(q) ||
        r.description?.toLowerCase().includes(q) ||
        r.language?.toLowerCase().includes(q)
    );
  }, [search, dedupedRepos]);

  const sortedRepos = useMemo(
    () => sortRepos(filteredRepos, sortPreference),
    [filteredRepos, sortPreference]
  );

  return (
    <>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground tracking-tight">
            All Repositories
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {dedupedRepos.length} repos in your vault
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1">
            <SearchBar value={search} onChange={setSearch} />
          </div>
          <SortDropdown value={sortPreference} onChange={setSortPreference} />
        </div>

        <RepoGrid repos={sortedRepos.map(r => ({ ...r, forkStalenessThreshold: r.isFork ? forkThreshold : undefined }))} onViewerOpen={handleViewerOpen} dragSource="repos" />
      </div>
      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
