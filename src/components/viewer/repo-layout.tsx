"use client";

import type { ReactNode } from "react";
import { Link } from "@/shell/link";
import { usePathname } from "@/shell/navigation";
import {
  BookOpen,
  Code,
  GitCommit,
  Network,
  CircleDot,
  GitPullRequest,
  Play,
  ArrowLeft,
  Star,
  GitFork,
} from "lucide-react";
import { SyncForkButton } from "@/components/github-viewer/sync-fork-button";
import { useRepoDetails } from "@/hooks/use-repo-details";
import { formatCount } from "@/lib/format";

/** The header and tabs around every page of one repo. */
export function RepoLayout({
  owner,
  repo,
  children,
}: {
  owner: string;
  repo: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // The header only adds these details when they arrive, so a failure shows nothing.
  const { data: repoData } = useRepoDetails(owner, repo);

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
      href: `/${owner}/${repo}/commits`,
      label: "Commits",
      icon: <GitCommit className="w-4 h-4" />,
    },
    {
      href: `/${owner}/${repo}/graph`,
      label: "Graph",
      icon: <Network className="w-4 h-4" />,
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
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-secondary">
        <div className="max-w-6xl mx-auto px-6">
          {/* Repo name */}
          <div className="flex items-center gap-3 py-4">
            <Link
              href="/"
              aria-label="Back to the dashboard"
              className="text-muted-foreground hover:text-primary transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="flex items-center gap-1.5 text-sm">
              <Link
                href={`/${owner}`}
                className="text-primary hover:underline"
              >
                {owner}
              </Link>
              <span className="text-muted-foreground">/</span>
              <Link
                href={`/${owner}/${repo}`}
                className="text-primary font-semibold hover:underline"
              >
                {repo}
              </Link>
            </div>
            {repoData && (
              <div className="flex items-center gap-4 ml-auto text-xs text-muted-foreground">
                {repoData.isFork &&
                  repoData.parentFullName &&
                  repoData.defaultBranch &&
                  repoData.behindBy != null &&
                  repoData.behindBy > 0 && (
                    <SyncForkButton
                      owner={owner}
                      repo={repo}
                      branch={repoData.defaultBranch}
                      behindBy={repoData.behindBy}
                      parentFullName={repoData.parentFullName}
                    />
                  )}
                {repoData.stargazersCount != null && (
                  <span className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-destructive" />
                    <span className="text-foreground">{formatCount(repoData.stargazersCount)}</span>
                  </span>
                )}
                {repoData.forksCount != null && (
                  <span className="flex items-center gap-1">
                    <GitFork className="w-3.5 h-3.5 text-primary" />
                    <span className="text-foreground">{formatCount(repoData.forksCount)}</span>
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
                  aria-current={isActive ? "page" : undefined}
                  className={`flex items-center gap-2 px-4 py-2 text-sm border-b-2 transition-colors ${
                    isActive
                      ? "text-primary border-primary"
                      : "text-muted-foreground border-transparent hover:text-foreground hover:border-border"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                  {tab.count != null && tab.count > 0 && (
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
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
