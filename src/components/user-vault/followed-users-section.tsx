"use client";

import { useState, useEffect } from "react";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { useFollowedUsers, useUnfollowUser } from "@/hooks/use-user-vault";
import { UserSearch } from "./user-search";
import { UserProfilePanel } from "./user-profile-panel";
import type { RepoCardData } from "@/components/dashboard/repo-card";

interface FollowedUsersSectionProps {
  onViewerOpen: (repo: RepoCardData) => void;
}

export function FollowedUsersSection({
  onViewerOpen,
}: FollowedUsersSectionProps) {
  const { data, isLoading } = useFollowedUsers();
  const unfollowUser = useUnfollowUser();
  const users = data?.users ?? [];

  // Expand by default if there are followed users
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (users.length > 0) setIsExpanded(true);
  }, [users.length]);

  const handleUnfollow = (login: string) => {
    unfollowUser.mutate(login);
  };

  return (
    <div className="space-y-3">
      {/* Section Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 w-full text-left group"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        )}
        <Users className="w-4 h-4 text-primary" />
        <span className="text-sm font-bold text-foreground">
          Following
        </span>
        <span className="text-xs text-muted-foreground">
          ({users.length})
        </span>
      </button>

      {isExpanded && (
        <div className="space-y-4">
          {/* Search */}
          <UserSearch />

          {/* User Cards Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="bg-card border border-border rounded-xl p-4 animate-pulse"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-muted/40" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-4 w-24 bg-muted/40 rounded" />
                      <div className="h-3 w-36 bg-muted/40 rounded" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-xl">
              <Users className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
              <p className="text-sm text-muted-foreground">
                Follow GitHub users to see their activity here
              </p>
              <p className="text-xs text-muted-foreground/70 mt-1">
                Use the search above to find developers
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {users.map((user) => (
                <UserProfilePanel
                  key={user.login}
                  login={user.login}
                  onViewerOpen={onViewerOpen}
                  onUnfollow={handleUnfollow}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
