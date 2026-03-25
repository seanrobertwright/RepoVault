"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

interface CollectionInfo {
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  repoCount: number;
}

interface CollectionDetailClientProps {
  collection: CollectionInfo;
  repos: RepoCardData[];
}

export function CollectionDetailClient({ collection, repos }: CollectionDetailClientProps) {
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const handleViewerOpen = useCallback((repo: RepoCardData) => setSelectedRepo(repo), []);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  return (
    <>
      <div className="flex flex-col gap-6">
        {/* Back link */}
        <Link
          href="/collections"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Collections
        </Link>

        {/* Header */}
        <div className="flex items-center gap-4">
          <div
            className="flex items-center justify-center w-14 h-14 rounded-xl shrink-0"
            style={{ backgroundColor: `${collection.color}20` }}
          >
            {collection.icon ? (
              <span className="text-2xl">{collection.icon}</span>
            ) : (
              <FolderOpen
                className="w-7 h-7"
                style={{
                  color: collection.color,
                  filter: `drop-shadow(0 0 6px ${collection.color}80)`,
                }}
              />
            )}
          </div>
          <div>
            <h1
              className="text-3xl font-bold text-primary tracking-tight"
              style={{ textShadow: "0 0 12px oklch(from var(--primary) l c h / 0.4)" }}
            >
              {collection.name}
            </h1>
            {collection.description && (
              <p className="text-sm text-muted-foreground mt-1">{collection.description}</p>
            )}
            <p className="text-xs text-muted-foreground mt-0.5">
              {collection.repoCount} {collection.repoCount === 1 ? "repository" : "repositories"}
            </p>
          </div>
        </div>

        {/* Repo grid */}
        {repos.length > 0 ? (
          <RepoGrid repos={repos} onViewerOpen={handleViewerOpen} />
        ) : (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No repositories in this collection yet.</p>
          </div>
        )}
      </div>
      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
