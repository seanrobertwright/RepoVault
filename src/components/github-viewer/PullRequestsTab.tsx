"use client";

import { useState, useEffect, useCallback } from "react";
import { GitPullRequest } from "lucide-react";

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
      return "bg-[#39ff14]";
    case "merged":
      return "bg-[#b44dff]";
    case "closed":
      return "bg-[#ff2d95]";
    default:
      return "bg-[#8888aa]";
  }
}

export function PullRequestsTab({ owner, name, onRateLimitUpdate }: PullRequestsTabProps) {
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

  // Loading skeleton
  if (loading) {
    const widths = ["100%", "85%", "95%", "75%", "90%", "80%"];
    return (
      <div className="flex flex-col gap-1 px-4 py-2">
        {widths.map((w, i) => (
          <div
            key={i}
            className="h-10 bg-[#16162a] rounded animate-pulse"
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
        <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
          <p>Couldn&apos;t load data</p>
          <a
            href={`https://github.com/${owner}/${name}/pulls`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#00f0ff] hover:text-[#00f0ff]/80 underline underline-offset-2 transition-colors mt-1 inline-block"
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
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[#39ff14]/10 border border-[#39ff14]/30 text-[#39ff14] hover:bg-[#39ff14]/20 transition-all"
        >
          + New PR
        </a>
      </div>

      {/* Empty state */}
      {prs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <GitPullRequest className="w-8 h-8 text-[#8888aa]/40 mb-3" />
          <p className="text-sm text-[#8888aa]">No pull requests</p>
        </div>
      ) : (
        <>
          {/* PR list */}
          <div>
            {prs.map((pr) => (
              <a
                key={pr.number}
                href={pr.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-3 border-b border-[#ff2d95]/8 hover:bg-[#00f0ff]/5 cursor-pointer transition-colors"
              >
                {/* State dot */}
                <span
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${prDotColor(pr.mergedState)}`}
                />

                {/* Title */}
                <span className="text-sm text-[#e0e0ff] truncate flex-1">
                  {pr.title}
                </span>

                {/* Right group: branch + date */}
                <span className="flex-shrink-0 flex items-center gap-2">
                  <span className="text-xs text-[#00f0ff] font-mono whitespace-nowrap">
                    {pr.head?.ref}
                  </span>
                  <span className="text-xs text-[#8888aa] whitespace-nowrap">
                    {timeAgo(pr.created_at)}
                  </span>
                </span>
              </a>
            ))}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="px-4 py-3">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className={`w-full py-2 text-xs font-medium text-[#00f0ff] bg-[#00f0ff]/5 border border-[#00f0ff]/20 rounded-lg hover:bg-[#00f0ff]/10 transition-all ${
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
