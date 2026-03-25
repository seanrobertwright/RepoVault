"use client";

import { useState, useEffect, useCallback } from "react";
import { AlertCircle } from "lucide-react";
import { IssueDetail } from "@/components/issues/issue-detail";

interface GitHubIssue {
  number: number;
  title: string;
  state: "open" | "closed";
  html_url: string;
  created_at: string;
  updated_at: string;
  labels: Array<{ name: string; color: string }>;
}

interface IssuesTabProps {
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

export function IssuesTab({ owner, name, onRateLimitUpdate }: IssuesTabProps) {
  const [selectedIssue, setSelectedIssue] = useState<number | null>(null);
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [rateLimitRemaining, setRateLimitRemaining] = useState(5000);
  const [rateLimitReset, setRateLimitReset] = useState(0);

  const fetchIssues = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!append) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      try {
        const res = await fetch(
          `/api/github/issues?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&state=${filter}&page=${pageNum}&per_page=25`,
          { credentials: "include" }
        );

        if (!res.ok) {
          if (res.status === 404) {
            setError("not-found");
          } else {
            const data = await res.json().catch(() => ({}));
            setError(data.error || `Error ${res.status}`);
          }
          return;
        }

        const data = await res.json();
        if (append) {
          setIssues((prev) => [...prev, ...data.items]);
        } else {
          setIssues(data.items);
        }
        setHasMore(data.hasMore);
        setRateLimitRemaining(data.rateLimitRemaining);
        setRateLimitReset(data.rateLimitReset);
        if (onRateLimitUpdate) {
          onRateLimitUpdate(data.rateLimitRemaining, data.rateLimitReset);
        }
      } catch {
        setError("Failed to load issues");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [owner, name, filter, onRateLimitUpdate]
  );

  useEffect(() => {
    setIssues([]);
    setPage(1);
    setSelectedIssue(null);
    fetchIssues(1, false);
  }, [owner, name, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchIssues(nextPage, true);
  };

  // Content replacement: show issue detail when selected
  if (selectedIssue !== null) {
    return (
      <IssueDetail
        owner={owner}
        name={name}
        number={selectedIssue}
        onBack={() => setSelectedIssue(null)}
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
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          <p>Couldn&apos;t load data</p>
          <a
            href={`https://github.com/${owner}/${name}/issues`}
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
      {/* Top bar: filter toggle + New Issue button */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter("open")}
            className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
              filter === "open"
                ? "bg-chart-5/10 border-chart-5/30 text-chart-5"
                : "bg-transparent border-border text-muted-foreground"
            }`}
          >
            Open{!hasMore && filter === "open" && issues.length > 0 ? ` (${issues.length})` : hasMore && filter === "open" ? ` (${issues.length}+)` : ""}
          </button>
          <button
            onClick={() => setFilter("closed")}
            className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
              filter === "closed"
                ? "bg-ring/10 border-ring/30 text-ring"
                : "bg-transparent border-border text-muted-foreground"
            }`}
          >
            Closed{!hasMore && filter === "closed" && issues.length > 0 ? ` (${issues.length})` : hasMore && filter === "closed" ? ` (${issues.length}+)` : ""}
          </button>
        </div>

        <a
          href={`https://github.com/${owner}/${name}/issues/new`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-chart-5/10 border border-chart-5/30 text-chart-5 hover:bg-chart-5/20 transition-all"
        >
          + New Issue
        </a>
      </div>

      {/* Empty state */}
      {issues.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <AlertCircle className="w-8 h-8 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">
            {filter === "open" ? "No open issues" : "No closed issues"}
          </p>
        </div>
      ) : (
        <>
          {/* Issue list */}
          <div>
            {issues.map((issue) => (
              <button
                key={issue.number}
                onClick={() => setSelectedIssue(issue.number)}
                className="flex items-center gap-2 px-4 py-3 border-b border-border/30 hover:bg-primary/5 cursor-pointer transition-colors w-full text-left"
              >
                {/* State dot */}
                <span
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${
                    issue.state === "open" ? "bg-chart-5" : "bg-ring"
                  }`}
                />

                {/* Title */}
                <span className="text-sm text-foreground truncate flex-1">
                  {issue.title}
                </span>

                {/* Right group: labels + date */}
                <span className="flex-shrink-0 flex items-center gap-2">
                  {issue.labels.slice(0, 3).map((label) => (
                    <span
                      key={label.name}
                      className="text-xs px-2 py-0.5 rounded-full border"
                      style={{
                        backgroundColor: `#${label.color}1a`,
                        borderColor: `#${label.color}33`,
                        color: `#${label.color}`,
                      }}
                    >
                      {label.name}
                    </span>
                  ))}
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {timeAgo(issue.created_at)}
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
