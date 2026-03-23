"use client";

import { RepoCard, type RepoCardData } from "./repo-card";

interface RepoGridProps {
  repos: RepoCardData[];
  onViewerOpen: (repo: RepoCardData) => void;
}

export function RepoGrid({ repos, onViewerOpen }: RepoGridProps) {
  if (repos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 mb-4 rounded-full bg-card border border-destructive/20 flex items-center justify-center">
          <span className="text-2xl">0</span>
        </div>
        <h3 className="text-foreground font-semibold text-lg mb-1">
          No repos found
        </h3>
        <p className="text-muted-foreground text-sm max-w-xs">
          Try adjusting your search or filters to find what you are looking for.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {repos.map((repo) => (
        <RepoCard key={repo.id} repo={repo} onViewerOpen={onViewerOpen} />
      ))}
    </div>
  );
}
