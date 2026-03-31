"use client";

import { Star, MapPin, Building, Users, UserMinus, ExternalLink } from "lucide-react";
import {
  useUserProfile,
  useUserContributions,
  type ContributionData,
} from "@/hooks/use-user-vault";
import type { RepoCardData } from "@/components/dashboard/repo-card";

interface UserProfilePanelProps {
  login: string;
  onViewerOpen: (repo: RepoCardData) => void;
  onUnfollow: (login: string) => void;
}

function ContributionGraph({ data }: { data: ContributionData }) {
  // Show last ~16 weeks (quarter view)
  const recentWeeks = data.weeks.slice(-16);
  const cellSize = 10;
  const gap = 2;
  const width = recentWeeks.length * (cellSize + gap);
  const height = 7 * (cellSize + gap);

  return (
    <div className="space-y-1">
      <svg
        width={width}
        height={height}
        className="block"
        role="img"
        aria-label={`${data.totalContributions} contributions in the last year`}
      >
        {recentWeeks.map((week, wi) =>
          week.contributionDays.map((day, di) => (
            <rect
              key={`${wi}-${di}`}
              x={wi * (cellSize + gap)}
              y={di * (cellSize + gap)}
              width={cellSize}
              height={cellSize}
              rx={2}
              fill={day.color}
              opacity={day.count === 0 ? 0.15 : 1}
            >
              <title>
                {day.date}: {day.count} contribution{day.count !== 1 ? "s" : ""}
              </title>
            </rect>
          ))
        )}
      </svg>
      <p className="text-xs text-muted-foreground">
        {data.totalContributions.toLocaleString()} contributions in the last year
      </p>
    </div>
  );
}

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-muted/40 rounded ${className}`}
    />
  );
}

export function UserProfilePanel({
  login,
  onViewerOpen,
  onUnfollow,
}: UserProfilePanelProps) {
  const { data: profile, isLoading: profileLoading } = useUserProfile(login);
  const { data: contributions, isLoading: contribLoading } =
    useUserContributions(login);

  if (profileLoading) {
    return (
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-3">
          <Skeleton className="w-12 h-12 rounded-full" />
          <div className="space-y-1.5 flex-1">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-36" />
          </div>
        </div>
        <Skeleton className="h-20 w-full" />
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const handleRepoClick = (repoName: string) => {
    const repoData: RepoCardData = {
      id: `github:${login}/${repoName}`,
      name: repoName,
      owner: login,
      fullName: `${login}/${repoName}`,
      description: null,
      language: null,
      stargazersCount: 0,
      forksCount: 0,
      source: "github",
      lastActivityAt: null,
      latestRelease: null,
      url: `https://github.com/${login}/${repoName}`,
    };
    onViewerOpen(repoData);
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3 transition-shadow hover:shadow-[var(--glow)]">
      {/* Header */}
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={profile.avatar_url}
          alt={profile.login}
          className="w-12 h-12 rounded-full border border-border"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-foreground truncate">
              {profile.login}
            </span>
            <a
              href={`https://github.com/${profile.login}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          {profile.name && (
            <p className="text-xs text-muted-foreground truncate">
              {profile.name}
            </p>
          )}
          {profile.bio && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
              {profile.bio}
            </p>
          )}
          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3" />
              {profile.followers.toLocaleString()} followers
            </span>
            {profile.company && (
              <span className="flex items-center gap-1">
                <Building className="w-3 h-3" />
                {profile.company}
              </span>
            )}
            {profile.location && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {profile.location}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Contribution Graph */}
      {contribLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : contributions ? (
        <ContributionGraph data={contributions} />
      ) : null}

      {/* Pinned Repos */}
      {profile.pinnedRepos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Pinned Repositories
          </p>
          <div className="grid gap-1.5">
            {profile.pinnedRepos.map((repo) => (
              <button
                key={repo.name}
                onClick={() => handleRepoClick(repo.name)}
                className="w-full text-left px-2.5 py-1.5 rounded-md bg-muted/30 hover:bg-muted/60 transition-colors group"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-foreground group-hover:text-primary transition-colors truncate">
                    {repo.name}
                  </span>
                  {repo.primaryLanguage && (
                    <span className="flex items-center gap-1 shrink-0">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{
                          backgroundColor: repo.primaryLanguage.color,
                        }}
                      />
                      <span className="text-[10px] text-muted-foreground">
                        {repo.primaryLanguage.name}
                      </span>
                    </span>
                  )}
                  <span className="flex items-center gap-0.5 ml-auto shrink-0 text-muted-foreground">
                    <Star className="w-3 h-3" />
                    <span className="text-[10px]">
                      {repo.stargazerCount.toLocaleString()}
                    </span>
                  </span>
                </div>
                {repo.description && (
                  <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                    {repo.description}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Unfollow */}
      <button
        onClick={() => onUnfollow(login)}
        className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-destructive transition-colors rounded-md hover:bg-destructive/10"
      >
        <UserMinus className="w-3 h-3" />
        Unfollow
      </button>
    </div>
  );
}
