"use client";

import { useState, useEffect, useCallback } from "react";
import { GitPullRequest } from "lucide-react";
import { PRDetail } from "@/components/pulls/pr-detail";

interface GitHubPullRequest {
  number: number;
  title: string;
  state: "open" | "closed";
  merged_at: string | null;
  mergedState: "open" | "merged" | "closed";
  html_url: string;
  created_at: string;
  head: { ref: string };
}

interface PullRequestsTabProps {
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

function prDotColor(mergedState: string): string {
  switch (mergedState) {
    case "open":
      return "bg-chart-5";
    case "merged":
      return "bg-ring";
    case "closed":
      return "bg-destructive";
    default:
      return "bg-muted-foreground";
  }
}

export function PullRequestsTab({ owner, name, onRateLimitUpdate }: PullRequestsTabProps) {
  const [selectedPR, setSelectedPR] = useState<number | null>(null);
  const [prs, setPrs] = useState<GitHubPullRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [rateLimitRemaining, setRateLimitRemaining] = useState(5000);
  const [rateLimitReset, setRateLimitReset] = useState(0);

  const fetchPRs = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!append) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      try {
        const res = await fetch(
          `/api/github/pulls?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&state=all&page=${pageNum}&per_page=25`,
          { credentials: "include" }
        );

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || `Error ${res.status}`);
          return;
        }

        const data = await res.json();
        if (append) {
          setPrs((prev) => [...prev, ...data.items]);
        } else {
          setPrs(data.items);
        }
        setHasMore(data.hasMore);
        setRateLimitRemaining(data.rateLimitRemaining);
        setRateLimitReset(data.rateLimitReset);
        if (onRateLimitUpdate) {
          onRateLimitUpdate(data.rateLimitRemaining, data.rateLimitReset);
        }
      } catch {
        setError("Failed to load pull requests");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [owner, name, onRateLimitUpdate]
  );

  useEffect(() => {
    setPrs([]);
    setPage(1);
    fetchPRs(1, false);
  }, [owner, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchPRs(nextPage, true);
  };

  // PR detail view replaces the list
  if (selectedPR !== null) {
    return (
      <PRDetail
        owner={owner}
        name={name}
        number={selectedPR}
        onBack={() => setSelectedPR(null)}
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
            href={`https://github.com/${owner}/${name}/pulls`}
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
      {/* Top bar: New PR button */}
      <div className="flex items-center justify-end px-4 py-3">
        <a
          href={`https://github.com/${owner}/${name}/compare`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-chart-5//10 border border-chart-5/30 text-chart-5 hover:bg-chart-5//20 transition-all"
        >
          + New PR
        </a>
      </div>

      {/* Empty state */}
      {prs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <GitPullRequest className="w-8 h-8 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">No pull requests</p>
        </div>
      ) : (
        <>
          {/* PR list */}
          <div>
            {prs.map((pr) => (
              <button
                key={pr.number}
                onClick={() => setSelectedPR(pr.number)}
                className="w-full flex items-center gap-2 px-4 py-3 border-b border-destructive/8 hover:bg-primary//5 cursor-pointer transition-colors text-left"
              >
                {/* State dot */}
                <span
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${prDotColor(pr.mergedState)}`}
                />

                {/* Title */}
                <span className="text-sm text-foreground truncate flex-1">
                  {pr.title}
                </span>

                {/* Right group: branch + date */}
                <span className="flex-shrink-0 flex items-center gap-2">
                  <span className="text-xs text-primary font-mono whitespace-nowrap">
                    {pr.head?.ref}
                  </span>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {timeAgo(pr.created_at)}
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
