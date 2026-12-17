"use client";

import { useState } from "react";
import { Star, GitFork, Clock, Tag, Package, Skull } from "lucide-react";
import { RepoThumbnail } from "@/components/repos/repo-thumbnail";
import { languageColors } from "@/lib/language-colors";
import { formatCount, timeAgo } from "@/lib/format";

/**
 * Source indicator icons.
 *
 * D-05: category source badges use a single neutral treatment
 * (`--muted-foreground`) rather than a per-source rainbow — the icon + label
 * still distinguish the source, but the color no longer competes for attention.
 * Genuine warning/success semantics (forks-behind red, up-to-date green) live
 * in the footer and are intentionally NOT neutralized.
 */
const NEUTRAL = "var(--muted-foreground)";
const sourceConfig = {
  star: { icon: Star, label: "Starred", color: NEUTRAL, secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  fork: { icon: GitFork, label: "Forked", color: NEUTRAL, secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  own: { icon: Star, label: "Owned", color: NEUTRAL, secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  manual: { icon: Tag, label: "Manual", color: NEUTRAL, secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  both: { icon: Star, label: "Starred & Forked", color: NEUTRAL, secondaryIcon: GitFork, secondaryColor: NEUTRAL },
  trending: { icon: Star, label: "Trending", color: NEUTRAL, secondaryIcon: null as typeof Star | null, secondaryColor: "" },
};

export interface RepoCardData {
  id: string;
  /** The ID to open it in the viewer with, when that isn't `id`. Another user's entry opens by its GitHub name. */
  viewerId?: string;
  name: string;
  owner: string;
  fullName: string;
  description?: string | null;
  language?: string | null;
  stargazersCount: number;
  forksCount: number;
  source: string;
  isFork?: boolean;
  parentFullName?: string | null;
  behindBy?: number | null;
  aheadBy?: number | null;
  forkCheckedAt?: string | null;
  forkStalenessThreshold?: number;
  lastActivityAt?: string | null;
  latestRelease?: string | null;
  url: string;
  tags?: { id: string; name: string; color: string }[];
}

interface RepoCardProps {
  repo: RepoCardData;
  onViewerOpen: (repo: RepoCardData) => void;
  /** Override outer wrapper classes (e.g. to suppress border in compound layouts) */
  className?: string;
}

const defaultCardClasses =
  "block group relative overflow-hidden rounded-xl h-full border border-primary/30 hover:border-primary/60 hover:shadow-[var(--glow)] transition-[border-color,box-shadow] duration-300 cursor-pointer";

export function RepoCard({ repo, onViewerOpen, className }: RepoCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  const langColor = repo.language
    ? languageColors[repo.language] || "var(--muted-foreground)"
    : null;

  const sourceInfo =
    sourceConfig[repo.source as keyof typeof sourceConfig] || sourceConfig.star;
  const SourceIcon = sourceInfo.icon;

  const timeAgoLabel = repo.lastActivityAt
    ? timeAgo(new Date(repo.lastActivityAt))
    : null;

  const handleClick = () => {
    onViewerOpen(repo);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={className ?? defaultCardClasses}
      onClick={handleClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleClick(); }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Dynamic README Thumbnail Background */}
      <RepoThumbnail repoId={repo.id} isHovered={isHovered} />

      <div className={`relative z-10 bg-card/90 backdrop-blur-sm p-5 flex flex-col gap-3 ${className ? "" : "h-full rounded-xl"}`}>
        {/* Header: name + source */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-foreground font-semibold text-base truncate group-hover:text-primary transition-colors">
              {repo.name}
            </h3>
            <p className="text-xs text-muted-foreground truncate group-hover:text-foreground/80 font-medium">{repo.owner}</p>
          </div>
          <div
            className="flex items-center gap-1 shrink-0 px-2 py-1 rounded-md text-xs backdrop-blur-md"
            style={{
              backgroundColor: `${sourceInfo.color}15`,
              color: sourceInfo.color,
            }}
            title={sourceInfo.label}
          >
            <SourceIcon className="w-3 h-3" />
            {sourceInfo.secondaryIcon && (
              <sourceInfo.secondaryIcon className="w-3 h-3" style={{ color: sourceInfo.secondaryColor }} />
            )}
            <span className="hidden sm:inline font-medium">{sourceInfo.label}</span>
          </div>
        </div>

        {/* Description — always rendered so every card reserves the same space */}
        {repo.description ? (
          <p className="text-sm text-muted-foreground group-hover:text-foreground/90 line-clamp-2 flex-1 transition-colors">
            {repo.description}
          </p>
        ) : (
          <p className="text-sm italic text-muted-foreground/60 line-clamp-2 flex-1">
            No description
          </p>
        )}

        {/* Tags — single non-wrapping row: ≤3 chips + "+N" overflow */}
        {repo.tags && repo.tags.length > 0 && (
          <div className="flex flex-nowrap items-center gap-1.5 overflow-hidden">
            {repo.tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="text-xs px-2 py-0.5 rounded-full border backdrop-blur-md font-medium shrink-0 whitespace-nowrap"
                style={{
                  borderColor: `${tag.color}40`,
                  color: tag.color,
                  backgroundColor: `${tag.color}10`,
                }}
              >
                {tag.name}
              </span>
            ))}
            {repo.tags.length > 3 && (
              <span className="text-xs text-muted-foreground px-1 group-hover:text-foreground/70 font-medium shrink-0 whitespace-nowrap">
                +{repo.tags.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Footer: stats — pinned to the card's bottom edge so rows align */}
        <div className="mt-auto flex items-center gap-4 pt-2 border-t border-primary/10 group-hover:border-primary/30 text-xs text-muted-foreground group-hover:text-foreground/80 transition-colors font-medium">
          {/* Language */}
          {repo.language && (
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                style={{ backgroundColor: langColor || "var(--muted-foreground)" }}
              />
              <span>{repo.language}</span>
            </div>
          )}

          {/* Stars */}
          <div className="flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-muted-foreground" />
            <span>{formatCount(repo.stargazersCount)}</span>
          </div>

          {/* Forks */}
          <div className="flex items-center gap-1">
            <GitFork className="w-3.5 h-3.5 text-muted-foreground" />
            <span>{formatCount(repo.forksCount)}</span>
          </div>

          {/* Latest release */}
          {repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto">
              <Package className="w-3.5 h-3.5 text-chart-5" />
              <span className="text-chart-5">{repo.latestRelease}</span>
            </div>
          )}

          {/* Last activity */}
          {timeAgoLabel && !repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto">
              <Clock className="w-3.5 h-3.5" />
              <span suppressHydrationWarning>{timeAgoLabel}</span>
            </div>
          )}

          {/* Fork freshness */}
          {repo.isFork && repo.forkCheckedAt && repo.behindBy != null && repo.behindBy > 0 && (
            <div className={`flex items-center gap-1 ml-auto ${
              repo.behindBy >= (repo.forkStalenessThreshold ?? 10)
                ? "text-destructive"
                : "text-muted-foreground"
            }`}>
              {repo.behindBy >= (repo.forkStalenessThreshold ?? 10) ? (
                <Skull className="w-3.5 h-3.5" />
              ) : null}
              <span>{repo.behindBy} behind</span>
            </div>
          )}
          {repo.isFork && repo.forkCheckedAt && repo.behindBy === 0 && (
            <div className="flex items-center gap-1 ml-auto text-green-500">
              <span className="text-xs">Up to date</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
