"use client";

import { useState } from "react";
import { Star, GitFork, Clock, Tag, Package } from "lucide-react";
import { RepoThumbnail } from "@/components/repos/repo-thumbnail";
import { languageColors } from "@/lib/language-colors";

/** Source indicator icons */
const sourceConfig = {
  star: { icon: Star, label: "Starred", color: "#ff2d95", secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  fork: { icon: GitFork, label: "Forked", color: "#b44dff", secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  manual: { icon: Tag, label: "Manual", color: "#00f0ff", secondaryIcon: null as typeof Star | null, secondaryColor: "" },
  both: { icon: Star, label: "Starred & Forked", color: "#ff2d95", secondaryIcon: GitFork, secondaryColor: "#b44dff" },
  trending: { icon: Star, label: "Trending", color: "#ff8c00", secondaryIcon: null as typeof Star | null, secondaryColor: "" },
};

export interface RepoCardData {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  source: string;
  lastActivityAt: string | null;
  latestRelease: string | null;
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
  "block group relative overflow-hidden rounded-xl h-full border border-[#00f0ff]/30 hover:border-[#00f0ff]/60 hover:shadow-[0_0_15px_rgba(0,240,255,0.15),0_0_30px_rgba(0,240,255,0.05)] transition-[border-color,box-shadow] duration-300 cursor-pointer";

export function RepoCard({ repo, onViewerOpen, className }: RepoCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  const langColor = repo.language
    ? languageColors[repo.language] || "#8888aa"
    : null;

  const sourceInfo =
    sourceConfig[repo.source as keyof typeof sourceConfig] || sourceConfig.star;
  const SourceIcon = sourceInfo.icon;

  const timeAgo = repo.lastActivityAt
    ? formatTimeAgo(new Date(repo.lastActivityAt))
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

      <div className={`relative z-10 bg-[#16162a]/90 backdrop-blur-sm p-5 flex flex-col gap-3 ${className ? "" : "h-full rounded-xl"}`}>
        {/* Header: name + source */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[#e0e0ff] font-semibold text-base truncate group-hover:text-[#00f0ff] transition-colors drop-shadow-md">
              {repo.name}
            </h3>
            <p className="text-xs text-[#8888aa] truncate group-hover:text-[#e0e0ff]/80 font-medium">{repo.owner}</p>
          </div>
          <div
            className="flex items-center gap-1 shrink-0 px-2 py-1 rounded-md text-xs backdrop-blur-md"
            style={{
              backgroundColor: `${sourceInfo.color}15`,
              color: sourceInfo.color,
            }}
            title={sourceInfo.label}
          >
            <SourceIcon className="w-3 h-3 drop-shadow-sm" />
            {sourceInfo.secondaryIcon && (
              <sourceInfo.secondaryIcon className="w-3 h-3 drop-shadow-sm" style={{ color: sourceInfo.secondaryColor }} />
            )}
            <span className="hidden sm:inline font-medium drop-shadow-sm">{sourceInfo.label}</span>
          </div>
        </div>

        {/* Description */}
        <p className="text-sm text-[#8888aa] group-hover:text-[#e0e0ff]/90 line-clamp-2 flex-1 drop-shadow-sm transition-colors">
          {repo.description || "No description"}
        </p>

        {/* Tags */}
        {repo.tags && repo.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {repo.tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="text-xs px-2 py-0.5 rounded-full border backdrop-blur-md font-medium"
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
              <span className="text-xs text-[#8888aa] px-1 group-hover:text-[#e0e0ff]/70 font-medium">
                +{repo.tags.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Footer: stats */}
        <div className="flex items-center gap-4 pt-2 border-t border-[#00f0ff]/10 group-hover:border-[#00f0ff]/30 text-xs text-[#8888aa] group-hover:text-[#e0e0ff]/80 transition-colors font-medium">
          {/* Language */}
          {repo.language && (
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                style={{ backgroundColor: langColor || "#8888aa" }}
              />
              <span className="drop-shadow-sm">{repo.language}</span>
            </div>
          )}

          {/* Stars */}
          <div className="flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-[#ff2d95]" />
            <span className="drop-shadow-sm">{formatCount(repo.stargazersCount)}</span>
          </div>

          {/* Forks */}
          <div className="flex items-center gap-1">
            <GitFork className="w-3.5 h-3.5 text-[#b44dff]" />
            <span className="drop-shadow-sm">{formatCount(repo.forksCount)}</span>
          </div>

          {/* Latest release */}
          {repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto">
              <Package className="w-3.5 h-3.5 text-[#39ff14]" />
              <span className="text-[#39ff14] drop-shadow-sm">{repo.latestRelease}</span>
            </div>
          )}

          {/* Last activity */}
          {timeAgo && !repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto drop-shadow-sm">
              <Clock className="w-3.5 h-3.5" />
              <span>{timeAgo}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toString();
}

function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "1d ago";
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
}
