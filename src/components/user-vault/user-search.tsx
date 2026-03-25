"use client";

import { useState, useRef, useEffect } from "react";
import { Search, UserPlus, UserCheck, Loader2 } from "lucide-react";
import {
  useUserSearch,
  useUserSuggestions,
  useFollowUser,
  useFollowedUsers,
  type SearchUser,
} from "@/hooks/use-user-vault";

export function UserSearch() {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: searchData, isLoading: isSearching } = useUserSearch(query);
  const { data: suggestData } = useUserSuggestions();
  const { data: followedData } = useFollowedUsers();
  const followUser = useFollowUser();

  const followedLogins = new Set(
    followedData?.users?.map((u) => u.login) ?? []
  );

  // Show suggestions when input is empty and focused, search results otherwise
  const displayUsers: SearchUser[] =
    query.length >= 2
      ? searchData?.users ?? []
      : suggestData?.users ?? [];

  const showDropdown = isOpen && (query.length >= 2 || displayUsers.length > 0);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleFollow = (login: string) => {
    followUser.mutate(login);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsOpen(true)}
          placeholder="Search GitHub users to follow..."
          className="w-full pl-9 pr-4 py-2 text-sm bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring/40"
        />
        {isSearching && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground animate-spin" />
        )}
      </div>

      {showDropdown && (
        <div className="absolute top-full left-0 right-0 mt-1 z-50 bg-card border border-border rounded-lg shadow-lg max-h-80 overflow-y-auto">
          {query.length < 2 && displayUsers.length > 0 && (
            <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground border-b border-border">
              Suggested from your vault
            </div>
          )}
          {displayUsers.length === 0 && query.length >= 2 && !isSearching && (
            <div className="px-3 py-4 text-sm text-muted-foreground text-center">
              No users found
            </div>
          )}
          {displayUsers.map((user) => {
            const isFollowed = followedLogins.has(user.login);
            return (
              <div
                key={user.login}
                className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 transition-colors"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={user.avatar_url}
                  alt={user.login}
                  className="w-8 h-8 rounded-full border border-border"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground truncate">
                      {user.login}
                    </span>
                    {user.name && (
                      <span className="text-xs text-muted-foreground truncate">
                        {user.name}
                      </span>
                    )}
                  </div>
                  {user.bio && (
                    <p className="text-xs text-muted-foreground truncate">
                      {user.bio}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleFollow(user.login)}
                  disabled={isFollowed || followUser.isPending}
                  className={`shrink-0 flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors ${
                    isFollowed
                      ? "bg-muted text-muted-foreground cursor-default"
                      : "bg-primary/20 text-primary hover:bg-primary/30"
                  }`}
                >
                  {isFollowed ? (
                    <>
                      <UserCheck className="w-3 h-3" />
                      Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3 h-3" />
                      Follow
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
