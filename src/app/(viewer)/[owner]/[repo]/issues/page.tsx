"use client";

import { useState, use } from "react";
import Link from "next/link";
import { CircleDot, CheckCircle, MessageSquare, Plus } from "lucide-react";
import { useIssueList } from "@/hooks/use-issues";
import { LabelBadge } from "@/components/issues/label-badge";

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "year", seconds: 31536000 },
    { label: "month", seconds: 2592000 },
    { label: "day", seconds: 86400 },
    { label: "hour", seconds: 3600 },
    { label: "minute", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

export default function IssueListPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const [state, setState] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useIssueList(owner, repo, state, page);
  const issues = Array.isArray(data) ? data : (data?.items ?? []);
  const hasMore = data?.hasMore ?? issues.length >= 25;

  // Reset page when switching state
  const handleStateChange = (newState: "open" | "closed") => {
    setState(newState);
    setPage(1);
  };

  // Loading skeleton
  if (isLoading) {
    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex gap-2">
            <div className="h-8 w-20 bg-[#16162a] rounded-lg animate-pulse" />
            <div className="h-8 w-20 bg-[#16162a] rounded-lg animate-pulse" />
          </div>
          <div className="h-8 w-28 bg-[#16162a] rounded-lg animate-pulse" />
        </div>
        <div className="border border-[#2a2a3a] rounded-xl overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-16 bg-[#12121f] border-b border-[#2a2a3a] last:border-b-0 animate-pulse"
              style={{ animationDelay: `${i * 0.05}s` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-6 text-sm text-[#ff2d95]">
        {error.message || "Failed to load issues"}
      </div>
    );
  }

  return (
    <div>
      {/* Top bar */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleStateChange("open")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              state === "open"
                ? "bg-[#39ff14]/10 border-[#39ff14]/30 text-[#39ff14]"
                : "bg-transparent border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff]"
            }`}
          >
            <CircleDot className="w-3.5 h-3.5" />
            Open
          </button>
          <button
            onClick={() => handleStateChange("closed")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              state === "closed"
                ? "bg-[#b44dff]/10 border-[#b44dff]/30 text-[#b44dff]"
                : "bg-transparent border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff]"
            }`}
          >
            <CheckCircle className="w-3.5 h-3.5" />
            Closed
          </button>
        </div>

        <Link
          href={`/${owner}/${repo}/issues/new`}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-all"
        >
          <Plus className="w-4 h-4" />
          New Issue
        </Link>
      </div>

      {/* Issue list */}
      {issues.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 border border-[#2a2a3a] rounded-xl bg-[#12121f]">
          <CircleDot className="w-10 h-10 text-[#8888aa]/30 mb-3" />
          <p className="text-sm text-[#8888aa]">
            {state === "open" ? "No open issues" : "No closed issues"}
          </p>
        </div>
      ) : (
        <div className="border border-[#2a2a3a] rounded-xl overflow-hidden">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {issues.map((issue: any) => (
            <Link
              key={issue.number}
              href={`/${owner}/${repo}/issues/${issue.number}`}
              className="flex items-start gap-3 px-4 py-3 bg-[#12121f] border-b border-[#2a2a3a] last:border-b-0 hover:bg-[#16162a] transition-colors"
            >
              {/* Status icon */}
              {issue.state === "open" ? (
                <CircleDot className="w-4 h-4 text-[#39ff14] mt-0.5 flex-shrink-0" />
              ) : (
                <CheckCircle className="w-4 h-4 text-[#b44dff] mt-0.5 flex-shrink-0" />
              )}

              {/* Title + meta */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-[#e0e0ff] hover:text-[#00f0ff]">
                    {issue.title}
                  </span>
                  {issue.labels.map((label: { name: string; color: string }) => (
                    <LabelBadge
                      key={label.name}
                      name={label.name}
                      color={label.color}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs text-[#8888aa]">
                  <span>#{issue.number}</span>
                  <span>opened {timeAgo(issue.created_at)}</span>
                  <span>by {issue.user?.login}</span>
                </div>
              </div>

              {/* Comment count */}
              {issue.comments > 0 && (
                <span className="flex items-center gap-1 text-xs text-[#8888aa] flex-shrink-0">
                  <MessageSquare className="w-3.5 h-3.5" />
                  {issue.comments}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}

      {/* Pagination */}
      {(hasMore || page > 1) && (
        <div className="flex items-center justify-center gap-3 mt-4">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-4 py-2 text-sm rounded-lg border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff] hover:border-[#00f0ff]/30 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <span className="text-sm text-[#8888aa]">Page {page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasMore}
            className="px-4 py-2 text-sm rounded-lg border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff] hover:border-[#00f0ff]/30 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
