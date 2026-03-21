"use client";

import { use, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  usePRDetail,
  usePRFiles,
  usePRReviews,
  usePRComments,
} from "@/hooks/use-pr";
import { PRStatusBadge } from "@/components/pulls/pr-status-badge";
import { PRChecks } from "@/components/pulls/pr-checks";
import { PRMergeBox } from "@/components/pulls/pr-merge-box";
import { PRFileList } from "@/components/pulls/pr-file-list";
import { PRDiffViewer } from "@/components/pulls/pr-diff-viewer";
import { AISummaryButton } from "@/components/ai/ai-summary-button";
import {
  ArrowLeft,
  GitBranch,
  ArrowRight,
  MessageSquare,
  Clock,
  CheckCircle,
  XCircle,
  Eye,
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

function reviewStateBadge(state: string) {
  switch (state) {
    case "APPROVED":
      return (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14]">
          <CheckCircle className="w-3 h-3" />
          Approved
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#ff2d95]/15 border border-[#ff2d95]/30 text-[#ff2d95]">
          <XCircle className="w-3 h-3" />
          Changes requested
        </span>
      );
    case "COMMENTED":
      return (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#8888aa]/15 border border-[#8888aa]/30 text-[#8888aa]">
          <Eye className="w-3 h-3" />
          Commented
        </span>
      );
    case "PENDING":
      return (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#ff6e27]/15 border border-[#ff6e27]/30 text-[#ff6e27]">
          <Clock className="w-3 h-3" />
          Pending
        </span>
      );
    default:
      return (
        <span className="text-xs text-[#8888aa]">{state}</span>
      );
  }
}

export default function PRDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; number: string }>;
}) {
  const { owner, repo, number: numStr } = use(params);
  const prNumber = parseInt(numStr, 10);

  const [activeTab, setActiveTab] = useState<"conversation" | "files">(
    "conversation"
  );

  const { data: pr, isLoading: prLoading, error: prError } = usePRDetail(
    owner,
    repo,
    prNumber
  );
  const { data: filesData, isLoading: filesLoading } = usePRFiles(
    owner,
    repo,
    prNumber
  );
  const files = Array.isArray(filesData) ? filesData : (filesData?.items ?? []);
  const { data: reviewsData } = usePRReviews(owner, repo, prNumber);
  const reviews = Array.isArray(reviewsData) ? reviewsData : (reviewsData?.items ?? []);
  const { data: commentsData } = usePRComments(owner, repo, prNumber);
  const comments = Array.isArray(commentsData) ? commentsData : (commentsData?.items ?? []);

  // Loading state
  if (prLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 bg-[#16162a] rounded-xl w-3/4 animate-pulse" />
        <div className="h-6 bg-[#16162a] rounded-xl w-1/2 animate-pulse" />
        <div className="h-40 bg-[#16162a] rounded-xl animate-pulse" />
      </div>
    );
  }

  // Error state
  if (prError || !pr) {
    return (
      <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
        {prError instanceof Error ? prError.message : prError || "Pull request not found"}
      </div>
    );
  }

  return (
    <div>
      {/* Back link */}
      <Link
        href={`/${owner}/${repo}/pulls`}
        className="inline-flex items-center gap-1.5 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Pull Requests
      </Link>

      {/* Header */}
      <div className="mb-6">
        <div className="flex items-start gap-3 mb-3">
          <h1 className="text-xl font-bold text-[#e0e0ff] flex-1">
            {pr.title}{" "}
            <span className="text-[#8888aa] font-normal">#{pr.number}</span>
          </h1>
          <PRStatusBadge
            state={pr.state}
            merged={!!pr.merged_at}
            draft={pr.draft}
          />
        </div>

        {/* Meta: author, timestamps, branches */}
        <div className="flex items-center gap-4 flex-wrap text-sm">
          {/* Author */}
          <div className="flex items-center gap-1.5">
            {pr.user?.avatar_url && (
              <img
                src={pr.user.avatar_url}
                alt={pr.user.login}
                className="w-5 h-5 rounded-full"
              />
            )}
            <span className="text-[#e0e0ff]">{pr.user?.login}</span>
          </div>

          {/* Timestamps */}
          <span className="text-[#8888aa]">
            opened {timeAgo(pr.created_at)}
          </span>

          {/* Branch info */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="px-2 py-0.5 rounded bg-[#00f0ff]/10 border border-[#00f0ff]/20 text-[#00f0ff] font-mono">
              {pr.head?.ref}
            </span>
            <ArrowRight className="w-3 h-3 text-[#8888aa]" />
            <span className="px-2 py-0.5 rounded bg-[#b44dff]/10 border border-[#b44dff]/20 text-[#b44dff] font-mono">
              {pr.base?.ref}
            </span>
          </div>
        </div>
      </div>

      {/* Tab switch */}
      <div className="flex items-center gap-1 mb-6 bg-[#16162a] border border-[#2a2a3a] rounded-xl p-1 w-fit">
        <button
          onClick={() => setActiveTab("conversation")}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            activeTab === "conversation"
              ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
              : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          Conversation
        </button>
        <button
          onClick={() => setActiveTab("files")}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            activeTab === "files"
              ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
              : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
          }`}
        >
          <GitBranch className="w-4 h-4" />
          Files changed
          {files.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#2a2a3a] text-[#8888aa]">
              {files.length}
            </span>
          )}
        </button>
      </div>

      {/* Tab content */}
      {activeTab === "conversation" ? (
        <div className="space-y-6">
          {/* PR body */}
          {pr.body && (
            <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-5">
              <div className="prose prose-invert prose-sm max-w-none overflow-x-auto break-words prose-headings:text-[#e0e0ff] prose-a:text-[#00f0ff] prose-code:text-[#ff6e27] prose-code:bg-[#12121f] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:break-all prose-pre:bg-[#12121f] prose-pre:border prose-pre:border-[#2a2a3a] prose-pre:overflow-x-auto">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {pr.body}
                </ReactMarkdown>
              </div>
            </div>
          )}

          {/* AI Summary */}
          <AISummaryButton
            feature="prSummary"
            content={`PR Title: ${pr.title}\n\nDescription:\n${pr.body || "No description"}\n\nFiles changed: ${files?.length || 0}\n\nDiff summary:\n${files?.map((f: { filename: string; additions: number; deletions: number }) => `${f.filename} (+${f.additions} -${f.deletions})`).join("\n") || "N/A"}`}
            systemPrompt="You are a PR reviewer. Summarize this pull request concisely: what it changes, why, and any notable design decisions. Use markdown formatting."
            label="Generate PR Summary"
          />

          {/* Reviews */}
          {reviews.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-[#8888aa] uppercase tracking-wider">
                Reviews
              </h3>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {reviews.map((review: any) => (
                <div
                  key={review.id}
                  className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4"
                >
                  <div className="flex items-center gap-2 mb-2">
                    {review.user?.avatar_url && (
                      <img
                        src={review.user.avatar_url}
                        alt={review.user.login}
                        className="w-5 h-5 rounded-full"
                      />
                    )}
                    <span className="text-sm font-medium text-[#e0e0ff]">
                      {review.user?.login}
                    </span>
                    {reviewStateBadge(review.state)}
                    <span className="text-xs text-[#8888aa] ml-auto">
                      {timeAgo(review.submitted_at)}
                    </span>
                  </div>
                  {review.body && (
                    <div className="prose prose-invert prose-sm max-w-none overflow-x-auto break-words prose-a:text-[#00f0ff] prose-pre:overflow-x-auto">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {review.body}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Comments */}
          {comments.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-[#8888aa] uppercase tracking-wider">
                Comments
              </h3>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {comments.map((comment: any) => (
                <div
                  key={comment.id}
                  className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4"
                >
                  <div className="flex items-center gap-2 mb-2">
                    {comment.user?.avatar_url && (
                      <img
                        src={comment.user.avatar_url}
                        alt={comment.user.login}
                        className="w-5 h-5 rounded-full"
                      />
                    )}
                    <span className="text-sm font-medium text-[#e0e0ff]">
                      {comment.user?.login}
                    </span>
                    <span className="text-xs text-[#8888aa] ml-auto">
                      {timeAgo(comment.created_at)}
                    </span>
                  </div>
                  {comment.body && (
                    <div className="prose prose-invert prose-sm max-w-none overflow-x-auto break-words prose-a:text-[#00f0ff] prose-pre:overflow-x-auto">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {comment.body}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* PR Checks */}
          {pr.head?.sha && (
            <PRChecks owner={owner} repo={repo} sha={pr.head.sha} />
          )}

          {/* Merge box */}
          <PRMergeBox owner={owner} repo={repo} number={prNumber} pr={pr} />
        </div>
      ) : (
        <div className="space-y-6">
          {filesLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 bg-[#16162a] rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              <PRFileList files={files} />
              <PRDiffViewer files={files} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
