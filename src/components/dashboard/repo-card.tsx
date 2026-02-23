"use client";

import Link from "next/link";
import { Star, GitFork, Clock, Tag, Package } from "lucide-react";

/** Language color mapping for common languages */
const languageColors: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  Ruby: "#701516",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  PHP: "#4F5D95",
  Shell: "#89e051",
  Dart: "#00B4AB",
  Lua: "#000080",
  Zig: "#ec915c",
  Elixir: "#6e4a7e",
  Haskell: "#5e5086",
  Scala: "#c22d40",
  Vue: "#41b883",
  CSS: "#563d7c",
  HTML: "#e34c26",
};

/** Source indicator icons */
const sourceConfig = {
  star: { icon: Star, label: "Starred", color: "#ff2d95" },
  fork: { icon: GitFork, label: "Forked", color: "#b44dff" },
  manual: { icon: Tag, label: "Manual", color: "#00f0ff" },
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

export function RepoCard({ repo }: { repo: RepoCardData }) {
  const langColor = repo.language
    ? languageColors[repo.language] || "#8888aa"
    : null;

  const sourceInfo =
    sourceConfig[repo.source as keyof typeof sourceConfig] || sourceConfig.star;
  const SourceIcon = sourceInfo.icon;

  const timeAgo = repo.lastActivityAt
    ? formatTimeAgo(new Date(repo.lastActivityAt))
    : null;

  return (
    <Link href={`/repos/${repo.id}`} className="block group">
      <div className="h-full bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-5 transition-all duration-300 hover:border-[#00f0ff]/50 hover:shadow-[0_0_20px_rgba(0,240,255,0.4)] flex flex-col gap-3">
        {/* Header: name + source */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[#e0e0ff] font-semibold text-base truncate group-hover:text-[#00f0ff] transition-colors">
              {repo.name}
            </h3>
            <p className="text-xs text-[#8888aa] truncate">{repo.owner}</p>
          </div>
          <div
            className="flex items-center gap-1 shrink-0 px-2 py-1 rounded-md text-xs"
            style={{
              backgroundColor: `${sourceInfo.color}15`,
              color: sourceInfo.color,
            }}
            title={sourceInfo.label}
          >
            <SourceIcon className="w-3 h-3" />
            <span className="hidden sm:inline">{sourceInfo.label}</span>
          </div>
        </div>

        {/* Description */}
        <p className="text-sm text-[#8888aa] line-clamp-2 flex-1">
          {repo.description || "No description"}
        </p>

        {/* Tags */}
        {repo.tags && repo.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {repo.tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="text-xs px-2 py-0.5 rounded-full border"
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
              <span className="text-xs text-[#8888aa] px-1">
                +{repo.tags.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Footer: stats */}
        <div className="flex items-center gap-4 pt-2 border-t border-[#ff2d95]/10 text-xs text-[#8888aa]">
          {/* Language */}
          {repo.language && (
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: langColor || "#8888aa" }}
              />
              <span>{repo.language}</span>
            </div>
          )}

          {/* Stars */}
          <div className="flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-[#ff2d95]" />
            <span>{formatCount(repo.stargazersCount)}</span>
          </div>

          {/* Forks */}
          <div className="flex items-center gap-1">
            <GitFork className="w-3.5 h-3.5 text-[#b44dff]" />
            <span>{formatCount(repo.forksCount)}</span>
          </div>

          {/* Latest release */}
          {repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto">
              <Package className="w-3.5 h-3.5 text-[#39ff14]" />
              <span className="text-[#39ff14]">{repo.latestRelease}</span>
            </div>
          )}

          {/* Last activity */}
          {timeAgo && !repo.latestRelease && (
            <div className="flex items-center gap-1 ml-auto">
              <Clock className="w-3.5 h-3.5" />
              <span>{timeAgo}</span>
            </div>
          )}
        </div>
      </div>
    </Link>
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
