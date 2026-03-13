"use client";

import { Star, GitFork, Code2, Database, Sparkles } from "lucide-react";
import Link from "next/link";

interface StatsBarProps {
  totalRepos: number;
  starredCount: number;
  forkedCount: number;
  languageCount: number;
}

const statItems = [
  {
    key: "trending",
    label: "AI Matches",
    icon: Sparkles,
    color: "#ff8c00",
    staticValue: "Top 5",
    href: "/trending",
  },
  {
    key: "total",
    label: "Total Repos",
    icon: Database,
    color: "#00f0ff",
    field: "totalRepos" as const,
  },
  {
    key: "starred",
    label: "Starred",
    icon: Star,
    color: "#ff2d95",
    field: "starredCount" as const,
  },
  {
    key: "forked",
    label: "Forked",
    icon: GitFork,
    color: "#b44dff",
    field: "forkedCount" as const,
  },
  {
    key: "languages",
    label: "Languages",
    icon: Code2,
    color: "#39ff14",
    field: "languageCount" as const,
  },
];

export function StatsBar({
  totalRepos,
  starredCount,
  forkedCount,
  languageCount,
}: StatsBarProps) {
  const values = { totalRepos, starredCount, forkedCount, languageCount };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
      {statItems.map((stat) => {
        const Icon = stat.icon;
        const displayValue = stat.staticValue ?? values[stat.field as keyof typeof values];

        const innerContent = (
          <div
            className={`bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-4 transition-all duration-300 hover:border-opacity-50 hover:shadow-[0_0_20px_rgba(0,240,255,0.15)] ${stat.href ? 'hover:-translate-y-1' : ''}`}
            style={{ 
              borderColor: `${stat.color}33`,
              boxShadow: stat.href ? `0 0 10px ${stat.color}20` : undefined
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex items-center justify-center w-10 h-10 rounded-lg"
                style={{ backgroundColor: `${stat.color}15` }}
              >
                <Icon
                  className="w-5 h-5"
                  style={{
                    color: stat.color,
                    filter: `drop-shadow(0 0 4px ${stat.color}80)`,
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
                <p className="text-xs text-[#8888aa]">{stat.label}</p>
              </div>
            </div>
          </div>
        );

        if (stat.href) {
          return (
            <Link href={stat.href} key={stat.key} className="block group">
              {innerContent}
            </Link>
          );
        }

        return <div key={stat.key}>{innerContent}</div>;
      })}
    </div>
  );
}
