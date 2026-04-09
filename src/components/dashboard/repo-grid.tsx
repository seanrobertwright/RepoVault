"use client";

import { RepoCard, type RepoCardData } from "./repo-card";
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
import type { RepoDragData } from "@/components/dnd/types";

interface RepoGridProps {
  repos: RepoCardData[];
  onViewerOpen: (repo: RepoCardData) => void;
  /** When set, cards are wrapped in DraggableRepoCard with this source tag */
  dragSource?: RepoDragData["source"];
}

export function RepoGrid({ repos, onViewerOpen, dragSource }: RepoGridProps) {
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
      {repos.map((repo) =>
        dragSource ? (
          <DraggableRepoCard key={repo.id} repo={repo} source={dragSource} onViewerOpen={onViewerOpen} />
        ) : (
          <RepoCard key={repo.id} repo={repo} onViewerOpen={onViewerOpen} />
        )
      )}
    </div>
  );
}
