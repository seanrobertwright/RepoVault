"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { FollowedUsersSection } from "@/components/user-vault/followed-users-section";
import { FollowersSection } from "@/components/user-vault/followers-section";
import { UserSearch } from "@/components/user-vault/user-search";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

export function UserVaultClient() {
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Users className="w-6 h-6 text-primary" />
          <h1
            className="text-2xl font-bold text-foreground"
            style={{ textShadow: "var(--glow-muted)" }}
          >
            User Vault
          </h1>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        Follow GitHub developers to track their activity, pinned repos, and contributions.
      </p>

      <div className="max-w-md">
        <UserSearch />
      </div>

      <FollowedUsersSection onViewerOpen={setSelectedRepo} />

      <FollowersSection />

      {selectedRepo && (
        <GitHubViewerPane
          repo={selectedRepo}
          onClose={() => setSelectedRepo(null)}
        />
      )}
    </div>
  );
}
