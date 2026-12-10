"use client";

import { useState } from "react";
import { GitCommit } from "lucide-react";
import { CommitDetail } from "@/components/commits/commit-detail";
import { usePagedGitHubList } from "@/hooks/use-paged-github-list";
import { timeAgo } from "@/lib/format";

interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name: string; date: string };
  };
  author: { login: string } | null;
}

interface CommitsTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

export function CommitsTab({ owner, name, onRateLimitUpdate }: CommitsTabProps) {
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);
  const { items: commits, hasMore, loading, loadingMore, failed, loadMore } = usePagedGitHubList<GitHubCommit>(
    `/api/github/commits?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
    onRateLimitUpdate
  );

  // Commit detail view (replaces list when a commit is selected)
  if (selectedCommit !== null) {
    return (
      <CommitDetail
        owner={owner}
        name={name}
        sha={selectedCommit}
        onBack={() => setSelectedCommit(null)}
      />
    );
  }

  // Loading skeleton
  if (loading) {
    const widths = ["100%", "85%", "95%", "75%", "90%", "80%"];
    return (
      <div className="flex flex-col gap-1 px-4 py-2">
        {widths.map((w, i) => (
          <div
            key={i}
            className="h-10 bg-card rounded animate-pulse"
            style={{ width: w, animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  // Error state
  if (failed) {
    return (
      <div className="mx-4 my-4">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          <p>Couldn&apos;t load data</p>
          <a
            href={`https://github.com/${owner}/${name}/commits`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:text-primary/80 underline underline-offset-2 transition-colors mt-1 inline-block"
          >
            View on GitHub
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Empty state */}
      {commits.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <GitCommit className="w-8 h-8 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">No commits found</p>
        </div>
      ) : (
        <>
          {/* Commit list */}
          <div>
            {commits.map((commit) => (
              <button
                key={commit.sha}
                onClick={() => setSelectedCommit(commit.sha)}
                className="w-full flex items-center gap-2 px-4 py-3 border-b border-destructive/8 hover:bg-primary/5 cursor-pointer transition-colors text-left"
              >
                {/* Short SHA */}
                <span className="text-xs text-primary font-mono flex-shrink-0 w-16">
                  {commit.sha.slice(0, 7)}
                </span>

                {/* Commit message first line */}
                <span className="text-sm text-foreground truncate flex-1">
                  {commit.commit.message.split("\n")[0]}
                </span>

                {/* Right group: author + date */}
                <span className="flex-shrink-0 flex items-center gap-2">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {commit.author?.login || commit.commit.author.name}
                  </span>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {timeAgo(commit.commit.author.date)}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="px-4 py-3">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className={`w-full py-2 text-xs font-medium text-primary bg-primary/5 border border-primary/20 rounded-lg hover:bg-primary/10 transition-all ${
                  loadingMore ? "opacity-50 cursor-not-allowed pointer-events-none" : ""
                }`}
              >
                {loadingMore ? "Loading..." : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
