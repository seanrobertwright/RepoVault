"use client";

import { Star, GitFork, Code2, Database, Sparkles, User, ChevronDown, Skull } from "lucide-react";
import Link from "next/link";

interface StatsBarProps {
  totalRepos: number;
  ownedCount: number;
  starredCount: number;
  forkedCount: number;
  languageCount: number;
  trendingRepoCount: number;
  forksBehindCount: number;
  totalForksChecked: number;
  // Filter props
  activeFilters: { owned: boolean; starred: boolean; forked: boolean; language: string | null };
  onToggleOwned: () => void;
  onToggleStarred: () => void;
  onToggleForked: () => void;
  onLanguageChange: (language: string | null) => void;
  languages: { name: string; count: number }[];
}

const statItems = [
  {
    key: "trending",
    label: "AI Matches",
    icon: Sparkles,
    color: "var(--chart-1)",
    staticValueKey: "trendingRepoCount" as const,
    href: "/trending",
  },
  {
    key: "total",
    label: "Total Repos",
    icon: Database,
    color: "var(--primary)",
    field: "totalRepos" as const,
  },
  {
    key: "owned",
    label: "My Repos",
    icon: User,
    color: "var(--chart-4)",
    field: "ownedCount" as const,
    filterable: true,
  },
  {
    key: "starred",
    label: "Starred",
    icon: Star,
    color: "var(--destructive)",
    field: "starredCount" as const,
    filterable: true,
  },
  {
    key: "forked",
    label: "Forked",
    icon: GitFork,
    color: "var(--ring)",
    field: "forkedCount" as const,
    filterable: true,
  },
  {
    key: "languages",
    label: "Languages",
    icon: Code2,
    color: "var(--chart-5)",
    field: "languageCount" as const,
  },
];

export function StatsBar({
  totalRepos,
  ownedCount,
  starredCount,
  forkedCount,
  languageCount,
  trendingRepoCount,
  forksBehindCount,
  totalForksChecked,
  activeFilters,
  onToggleOwned,
  onToggleStarred,
  onToggleForked,
  onLanguageChange,
  languages,
}: StatsBarProps) {
  const values = { totalRepos, ownedCount, starredCount, forkedCount, languageCount };

  const getFilterActive = (key: string): boolean => {
    if (key === "owned") return activeFilters.owned;
    if (key === "starred") return activeFilters.starred;
    if (key === "forked") return activeFilters.forked;
    return false;
  };

  const getFilterHandler = (key: string): (() => void) | undefined => {
    if (key === "owned") return onToggleOwned;
    if (key === "starred") return onToggleStarred;
    if (key === "forked") return onToggleForked;
    return undefined;
  };

  const getAriaLabel = (key: string, isActive: boolean): string => {
    if (key === "owned") return isActive ? "Remove my repos filter" : "Filter by my repos";
    if (key === "starred") return isActive ? "Remove starred filter" : "Filter by starred repos";
    if (key === "forked") return isActive ? "Remove forked filter" : "Filter by forked repos";
    return "";
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-7 gap-4">
      {statItems.map((stat) => {
        const Icon = stat.icon;
        const displayValue = "staticValueKey" in stat
          ? `Top ${trendingRepoCount >= 100 ? "30+" : trendingRepoCount}`
          : values[stat.field as keyof typeof values];
        const isActive = getFilterActive(stat.key);
        const filterHandler = getFilterHandler(stat.key);

        const cardStyle: React.CSSProperties = {
          borderColor: isActive ? stat.color : "var(--border)",
          borderWidth: "1px",
          boxShadow: isActive
            ? `0 0 15px oklch(from ${stat.color} l c h / 0.4), inset 0 0 15px oklch(from ${stat.color} l c h / 0.1)`
            : undefined,
          borderBottomWidth: isActive ? "2px" : undefined,
          borderBottomColor: isActive ? stat.color : undefined,
        };

        const cardContent = (
          <div className="flex items-center gap-3">
            <div
              className="flex items-center justify-center w-10 h-10 rounded-lg"
              style={{ backgroundColor: `oklch(from ${stat.color} l c h / 0.1)` }}
            >
              <Icon
                className="w-5 h-5"
                style={{
                  color: stat.color,
                  filter: `drop-shadow(0 0 4px oklch(from ${stat.color} l c h / 0.5))`,
                }}
              />
            </div>
            <div>
              <p
                className="text-2xl font-bold"
                style={{ color: stat.color }}
              >
                {displayValue}
              </p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        );

        // Clickable filterable stat cards (starred, forked)
        if (stat.filterable && filterHandler) {
          return (
            <button
              key={stat.key}
              onClick={filterHandler}
              className="bg-card border rounded-xl p-4 transition-all duration-300 hover:border-opacity-50 hover:shadow-[var(--glow-muted)] cursor-pointer text-left"
              style={cardStyle}
              aria-label={getAriaLabel(stat.key, isActive)}
            >
              {cardContent}
            </button>
          );
        }

        // Link stat cards (AI Matches)
        if (stat.href) {
          return (
            <Link href={stat.href} key={stat.key} className="block group">
              <div
                className="bg-card border rounded-xl p-4 transition-all duration-300 hover:border-opacity-50 hover:shadow-[var(--glow-muted)] hover:-translate-y-1"
                style={cardStyle}
              >
                {cardContent}
              </div>
            </Link>
          );
        }

        // Non-interactive stat cards (Total Repos, Languages)
        return (
          <div key={stat.key}>
            <div
              className="bg-card border rounded-xl p-4 transition-all duration-300 hover:border-opacity-50 hover:shadow-[var(--glow-muted)]"
              style={cardStyle}
            >
              {cardContent}
            </div>
          </div>
        );
      })}

      {forksBehindCount > 0 && (
          <div className="col-span-full flex items-center gap-2 px-4 py-2 rounded-lg bg-destructive/5 border border-destructive/20 text-sm">
            <Skull className="w-4 h-4 text-destructive shrink-0" />
            <span className="text-destructive font-medium">
              {forksBehindCount} of {totalForksChecked} forks behind upstream
            </span>
          </div>
        )}

      {/* Language dropdown */}
      <div className="relative">
        <select
          value={activeFilters.language || ""}
          onChange={(e) => onLanguageChange(e.target.value || null)}
          className="w-full bg-card border rounded-xl px-3 py-2 text-sm appearance-none cursor-pointer pr-8 h-full min-h-[72px] transition-all duration-300"
          style={{
            borderColor: activeFilters.language ? "var(--chart-5)" : "var(--border)",
            color: activeFilters.language ? "var(--foreground)" : "var(--muted-foreground)",
            boxShadow: activeFilters.language ? "0 0 10px oklch(from var(--chart-5) l c h / 0.2)" : undefined,
          }}
          aria-label="Filter by programming language"
        >
          <option value="">All Languages</option>
          {languages.map((lang) => (
            <option key={lang.name} value={lang.name}>
              {lang.name} ({lang.count})
            </option>
          ))}
        </select>
        <ChevronDown
          className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
          style={{ color: "var(--chart-5)", filter: "drop-shadow(0 0 4px oklch(from var(--chart-5) l c h / 0.5))" }}
        />
      </div>
    </div>
  );
}
