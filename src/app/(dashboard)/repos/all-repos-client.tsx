"use client";

import { useState, useMemo, useCallback } from "react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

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

export function AllReposClient({ repos }: { repos: RepoCardData[] }) {
  const [search, setSearch] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const handleViewerOpen = useCallback((repo: RepoCardData) => setSelectedRepo(repo), []);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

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

  return (
    <>
      <div className="flex flex-col gap-6">
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
          >
            All Repositories
          </h1>
          <p className="text-sm text-[#8888aa] mt-1">
            {dedupedRepos.length} repos in your vault
          </p>
        </div>

        <SearchBar value={search} onChange={setSearch} />

        <RepoGrid repos={filteredRepos} onViewerOpen={handleViewerOpen} />
      </div>
      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
