"use client";

import { useState, useEffect, useCallback } from "react";
import { GitCommit } from "lucide-react";
import { CommitDetail } from "@/components/commits/commit-detail";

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

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "y", seconds: 31536000 },
    { label: "mo", seconds: 2592000 },
    { label: "d", seconds: 86400 },
    { label: "h", seconds: 3600 },
    { label: "m", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count}${label} ago`;
  }
  return "just now";
}

export function CommitsTab({ owner, name, onRateLimitUpdate }: CommitsTabProps) {
  const [commits, setCommits] = useState<GitHubCommit[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [rateLimitRemaining, setRateLimitRemaining] = useState(5000);
  const [rateLimitReset, setRateLimitReset] = useState(0);
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);

  const fetchCommits = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!append) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      try {
        const res = await fetch(
          `/api/github/commits?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&page=${pageNum}&per_page=25`,
          { credentials: "include" }
        );

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || `Error ${res.status}`);
          return;
        }

        const data = await res.json();
        if (append) {
          setCommits((prev) => [...prev, ...data.items]);
        } else {
          setCommits(data.items);
        }
        setHasMore(data.hasMore);
        setRateLimitRemaining(data.rateLimitRemaining);
        setRateLimitReset(data.rateLimitReset);
        if (onRateLimitUpdate) {
          onRateLimitUpdate(data.rateLimitRemaining, data.rateLimitReset);
        }
      } catch {
        setError("Failed to load commits");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [owner, name, onRateLimitUpdate]
  );

  useEffect(() => {
    setCommits([]);
    setPage(1);
    fetchCommits(1, false);
  }, [owner, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchCommits(nextPage, true);
  };

  // Commit detail view (replaces list when a commit is selected)
  if (selectedCommit !== null) {
    return (
      <CommitDetail
        owner={owner}
        name={name}
        sha={selectedCommit}
        onBack={() => setSelectedCommit(null)}
        onRateLimitUpdate={onRateLimitUpdate}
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
  if (error) {
    return (
      <div className="mx-4 my-4">
        <div className="bg-destructive//10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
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
                onClick={handleLoadMore}
                disabled={loadingMore}
                className={`w-full py-2 text-xs font-medium text-primary bg-primary//5 border border-primary/20 rounded-lg hover:bg-primary//10 transition-all ${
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
