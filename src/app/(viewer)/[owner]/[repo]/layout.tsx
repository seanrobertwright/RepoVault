"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Code,
  CircleDot,
  GitPullRequest,
  Play,
  ArrowLeft,
  Star,
  GitFork,
} from "lucide-react";

interface RepoData {
  fullName: string;
  description: string | null;
  openIssuesCount: number;
  url: string;
  stargazersCount?: number;
  forksCount?: number;
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toString();
}

export default function ViewerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const pathname = usePathname();
  const [repoData, setRepoData] = useState<RepoData | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(
          `/api/github/repo?fullName=${encodeURIComponent(`${owner}/${repo}`)}`,
          { credentials: "include" }
        );
        if (res.ok) {
          const data = await res.json();
          setRepoData(data);
        }
      } catch {
        // ignore
      }
    }
    load();
  }, [owner, repo]);

  const tabs = [
    {
      href: `/${owner}/${repo}`,
      label: "Overview",
      icon: <BookOpen className="w-4 h-4" />,
      exact: true,
    },
    {
      href: `/${owner}/${repo}/tree`,
      label: "Code",
      icon: <Code className="w-4 h-4" />,
    },
    {
      href: `/${owner}/${repo}/issues`,
      label: "Issues",
      icon: <CircleDot className="w-4 h-4" />,
      count: repoData?.openIssuesCount,
    },
    {
      href: `/${owner}/${repo}/pulls`,
      label: "Pull Requests",
      icon: <GitPullRequest className="w-4 h-4" />,
    },
    {
      href: `/${owner}/${repo}/actions`,
      label: "Actions",
      icon: <Play className="w-4 h-4" />,
      match: "actions",
    },
  ];

  return (
    <div className="min-h-screen bg-[#0a0a14]">
      {/* Header */}
      <div className="border-b border-[#2a2a3a] bg-[#12121f]">
        <div className="max-w-6xl mx-auto px-6">
          {/* Repo name */}
          <div className="flex items-center gap-3 py-4">
            <Link
              href="/"
              className="text-[#8888aa] hover:text-[#00f0ff] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="flex items-center gap-1.5 text-sm">
              <Link
                href={`/${owner}`}
                className="text-[#00f0ff] hover:underline"
              >
                {owner}
              </Link>
              <span className="text-[#8888aa]">/</span>
              <Link
                href={`/${owner}/${repo}`}
                className="text-[#00f0ff] font-semibold hover:underline"
              >
                {repo}
              </Link>
            </div>
            {repoData && (
              <div className="flex items-center gap-4 ml-auto text-xs text-[#8888aa]">
                {repoData.stargazersCount != null && (
                  <span className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-[#ff6e27]" />
                    <span className="text-[#e0e0ff]">{formatCount(repoData.stargazersCount)}</span>
                  </span>
                )}
                {repoData.forksCount != null && (
                  <span className="flex items-center gap-1">
                    <GitFork className="w-3.5 h-3.5 text-[#00f0ff]" />
                    <span className="text-[#e0e0ff]">{formatCount(repoData.forksCount)}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Tabs */}
          <nav className="flex items-center gap-1 -mb-px">
            {tabs.map((tab) => {
              const isActive = tab.exact
                ? pathname === tab.href
                : pathname.startsWith(tab.href);

              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`flex items-center gap-2 px-4 py-2 text-sm border-b-2 transition-colors ${
                    isActive
                      ? "text-[#00f0ff] border-[#00f0ff]"
                      : "text-[#8888aa] border-transparent hover:text-[#e0e0ff] hover:border-[#2a2a3a]"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                  {tab.count != null && tab.count > 0 && (
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-[#2a2a3a] text-[#8888aa]">
                      {formatCount(tab.count)}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Page content */}
      <div className="max-w-6xl mx-auto px-6 py-6">{children}</div>
    </div>
  );
}
