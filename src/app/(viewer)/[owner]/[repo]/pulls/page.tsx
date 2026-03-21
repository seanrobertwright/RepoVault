"use client";

import { use, useState } from "react";
import Link from "next/link";
import { usePRList } from "@/hooks/use-pr";
import { PRStatusBadge } from "@/components/pulls/pr-status-badge";
import {
  GitPullRequest,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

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
    if (count >= 1)
      return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

export default function PRListPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const [stateFilter, setStateFilter] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);

  const { data, isLoading: loading, error } = usePRList(
    owner,
    repo,
    stateFilter,
    page
  );
  const prs = Array.isArray(data) ? data : (data?.items ?? []);
  const hasMore = prs.length >= 25;

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1
          className="text-xl font-bold text-[#e0e0ff] flex items-center gap-2"
          style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.2)" }}
        >
          <GitPullRequest className="w-5 h-5 text-[#00f0ff]" />
          Pull Requests
        </h1>
      </div>

      {/* State filter tabs */}
      <div className="flex items-center gap-1 mb-6 bg-[#16162a] border border-[#2a2a3a] rounded-xl p-1 w-fit">
        <button
          onClick={() => {
            setStateFilter("open");
            setPage(1);
          }}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            stateFilter === "open"
              ? "bg-[#39ff14]/15 text-[#39ff14] border border-[#39ff14]/30"
              : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
          }`}
        >
          Open
        </button>
        <button
          onClick={() => {
            setStateFilter("closed");
            setPage(1);
          }}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            stateFilter === "closed"
              ? "bg-[#ff2d95]/15 text-[#ff2d95] border border-[#ff2d95]/30"
              : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
          }`}
        >
          Closed
        </button>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4 animate-pulse"
            >
              <div className="h-5 bg-[#12121f] rounded w-3/4 mb-3" />
              <div className="flex gap-3">
                <div className="h-4 bg-[#12121f] rounded w-16" />
                <div className="h-4 bg-[#12121f] rounded w-24" />
                <div className="h-4 bg-[#12121f] rounded w-20" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
          {error instanceof Error ? error.message : String(error)}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && prs.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16">
          <GitPullRequest className="w-12 h-12 text-[#8888aa]/30 mb-4" />
          <p className="text-sm text-[#8888aa]">
            No {stateFilter} pull requests
          </p>
        </div>
      )}

      {/* PR cards */}
      {!loading && !error && prs.length > 0 && (
        <div className="space-y-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {prs.map((pr: any) => (
            <Link
              key={pr.number}
              href={`/${owner}/${repo}/pulls/${pr.number}`}
              className="block bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4 hover:border-[#00f0ff]/30 hover:bg-[#16162a]/80 transition-all group"
            >
              <div className="flex items-start gap-3">
                {/* PR info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-xs text-[#8888aa] font-mono">
                      #{pr.number}
                    </span>
                    <h3 className="text-sm font-medium text-[#e0e0ff] group-hover:text-[#00f0ff] transition-colors truncate">
                      {pr.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <PRStatusBadge
                      state={pr.state}
                      merged={!!pr.merged_at}
                      draft={pr.draft}
                    />

                    {/* Author */}
                    <div className="flex items-center gap-1.5">
                      {pr.user?.avatar_url && (
                        <img
                          src={pr.user.avatar_url}
                          alt={pr.user.login}
                          className="w-4 h-4 rounded-full"
                        />
                      )}
                      <span className="text-xs text-[#8888aa]">
                        {pr.user?.login}
                      </span>
                    </div>

                    {/* Timestamp */}
                    <span className="text-xs text-[#8888aa]">
                      {timeAgo(pr.created_at)}
                    </span>

                    {/* Labels */}
                    {pr.labels?.map((label: { id: number; name: string; color: string }) => (
                      <span
                        key={label.id}
                        className="text-[10px] px-2 py-0.5 rounded-full border"
                        style={{
                          color: `#${label.color}`,
                          borderColor: `#${label.color}40`,
                          backgroundColor: `#${label.color}15`,
                        }}
                      >
                        {label.name}
                      </span>
                    ))}

                    {/* Comment count */}
                    {pr.comments > 0 && (
                      <span className="flex items-center gap-1 text-xs text-[#8888aa]">
                        <MessageSquare className="w-3 h-3" />
                        {pr.comments}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Pagination */}
      {!loading && !error && (page > 1 || hasMore) && (
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className={`flex items-center gap-1 px-4 py-2 text-sm rounded-lg border transition-all ${
              page <= 1
                ? "border-[#2a2a3a] text-[#8888aa]/50 cursor-not-allowed"
                : "border-[#2a2a3a] text-[#e0e0ff] hover:border-[#00f0ff]/30 hover:text-[#00f0ff]"
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>
          <span className="text-sm text-[#8888aa]">Page {page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasMore}
            className={`flex items-center gap-1 px-4 py-2 text-sm rounded-lg border transition-all ${
              !hasMore
                ? "border-[#2a2a3a] text-[#8888aa]/50 cursor-not-allowed"
                : "border-[#2a2a3a] text-[#e0e0ff] hover:border-[#00f0ff]/30 hover:text-[#00f0ff]"
            }`}
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
