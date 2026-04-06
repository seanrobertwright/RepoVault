"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  UserPlus,
  UserCheck,
  Users,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { useFollowers, useFollowUser, useFollowedUsers } from "@/hooks/use-user-vault";

export function FollowersSection() {
  const { data, isLoading } = useFollowers();
  const { data: followedData } = useFollowedUsers();
  const followUser = useFollowUser();
  const [isExpanded, setIsExpanded] = useState(true);

  const followers = data?.followers ?? [];
  const followedLogins = new Set(
    followedData?.users?.map((u) => u.login) ?? []
  );

  const handleFollowBack = (login: string) => {
    followUser.mutate(login);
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
        <span className="text-sm font-bold text-foreground">Followers</span>
        <span className="text-xs text-muted-foreground">
          ({followers.length})
        </span>
      </button>

      {isExpanded && (
        <div className="space-y-2">
          {isLoading ? (
            <div className="flex items-center gap-2 py-4 justify-center text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">Loading followers...</span>
            </div>
          ) : followers.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-xl">
              <Users className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
              <p className="text-sm text-muted-foreground">
                No followers found
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {followers.map((follower) => {
                const isFollowingBack =
                  follower.followingBack || followedLogins.has(follower.login);
                return (
                  <div
                    key={follower.login}
                    className="flex items-center gap-3 px-3 py-2.5 bg-card border border-border rounded-lg hover:shadow-[var(--glow)] transition-shadow"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={follower.avatar_url}
                      alt={follower.login}
                      className="w-8 h-8 rounded-full border border-border"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-foreground truncate">
                          {follower.login}
                        </span>
                        <a
                          href={`https://github.com/${follower.login}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <button
                      onClick={() => handleFollowBack(follower.login)}
                      disabled={isFollowingBack || followUser.isPending}
                      className={`shrink-0 flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors ${
                        isFollowingBack
                          ? "bg-muted text-muted-foreground cursor-default"
                          : "bg-primary/20 text-primary hover:bg-primary/30"
                      }`}
                    >
                      {isFollowingBack ? (
                        <>
                          <UserCheck className="w-3 h-3" />
                          Following
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3 h-3" />
                          Follow Back
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
