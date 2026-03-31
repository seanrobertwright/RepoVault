"use client";

import { useState } from "react";
import {
  ArrowLeft,
  GitBranch,
  MessageSquare,
  FileCode,
  CheckCircle,
  Shield,
  GitMerge,
  Send,
  Loader2,
  ExternalLink,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { usePRDetailView, useAddPRComment } from "@/hooks/use-pr-detail";
import { PRStatusBadge } from "@/components/pulls/pr-status-badge";
import { PRTimeline } from "@/components/pulls/pr-timeline";
import { PRFileList } from "@/components/pulls/pr-file-list";
import { PRDiffViewer } from "@/components/pulls/pr-diff-viewer";
import { PRChecks } from "@/components/pulls/pr-checks";
import { PRMergeBox } from "@/components/pulls/pr-merge-box";
import { PRReviewPanel } from "@/components/pulls/pr-review-panel";
import { FollowUserButton } from "@/components/user-vault/follow-user-button";

interface PRDetailProps {
  owner: string;
  name: string;
  number: number;
  onBack: () => void;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

type Tab = "conversation" | "files" | "checks" | "review";

export function PRDetail({
  owner,
  name,
  number,
  onBack,
  onRateLimitUpdate,
}: PRDetailProps) {
  const [activeTab, setActiveTab] = useState<Tab>("conversation");
  const [commentText, setCommentText] = useState("");

  const { pr, files, reviews, comments, checks, isLoading, error, refetch } =
    usePRDetailView(owner, name, number, { onRateLimitUpdate });

  const addComment = useAddPRComment(owner, name, number);

  const handleAddComment = async () => {
    if (!commentText.trim()) return;
    try {
      await addComment.mutateAsync(commentText.trim());
      setCommentText("");
      refetch();
    } catch {
      // Error handled by mutation state
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 px-4 py-4">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to pull requests
        </button>
        <div className="space-y-3">
          <div className="h-6 w-3/4 bg-card rounded animate-pulse" />
          <div className="h-4 w-1/2 bg-card rounded animate-pulse" />
          <div className="h-32 bg-card rounded animate-pulse" />
          <div className="h-20 bg-card rounded animate-pulse" />
        </div>
      </div>
    );
  }

  // Error state
  if (error || !pr) {
    return (
      <div className="px-4 py-4">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to pull requests
        </button>
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          <p>Failed to load pull request #{number}</p>
          {error && (
            <p className="text-xs mt-1 opacity-70">{error.message}</p>
          )}
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    {
      id: "conversation",
      label: "Conversation",
      icon: <MessageSquare className="w-3.5 h-3.5" />,
    },
    {
      id: "files",
      label: `Files (${pr.changed_files ?? files.length})`,
      icon: <FileCode className="w-3.5 h-3.5" />,
    },
    {
      id: "checks",
      label: "Checks",
      icon: <CheckCircle className="w-3.5 h-3.5" />,
    },
    {
      id: "review",
      label: "Review",
      icon: <Shield className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="flex flex-col min-h-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border space-y-2">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to pull requests
        </button>

        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-medium text-foreground leading-snug">
              {pr.title}{" "}
              <span className="text-muted-foreground font-normal">
                #{number}
              </span>
            </h2>
          </div>
          <PRStatusBadge
            state={pr.state}
            merged={!!pr.merged}
            draft={!!pr.draft}
          />
        </div>

        {/* Author */}
        {pr.user && (
          <div className="flex items-center gap-2">
            {pr.user.avatar_url && (
              <img
                src={pr.user.avatar_url}
                alt={pr.user.login}
                className="w-4 h-4 rounded-full border border-border"
              />
            )}
            <span className="text-xs text-muted-foreground">{pr.user.login}</span>
            <FollowUserButton login={pr.user.login} />
          </div>
        )}

        {/* Branch info */}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <GitBranch className="w-3 h-3" />
          <span className="font-mono text-primary">{pr.head?.ref}</span>
          <ArrowLeft className="w-3 h-3" />
          <span className="font-mono">{pr.base?.ref}</span>
          <a
            href={pr.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto text-primary hover:text-primary/80 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* PR body */}
        {pr.body && (
          <div className="mt-2 p-3 bg-card/50 border border-border rounded-lg prose prose-invert prose-sm max-w-none text-foreground">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {pr.body}
            </ReactMarkdown>
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex items-center gap-1 px-4 py-2 border-b border-border overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
              activeTab === tab.id
                ? "bg-primary/15 border border-primary/30 text-primary"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {activeTab === "conversation" && (
          <>
            {/* Timeline */}
            <PRTimeline reviews={reviews} />

            {/* General comments (issue-level) */}
            {/* The timeline currently only shows reviews; we could extend it
                but for now the comment form below handles new general comments. */}

            {/* Merge box */}
            <PRMergeBox owner={owner} repo={name} number={number} pr={pr} />

            {/* Comment form */}
            <div className="border border-border rounded-xl p-4 bg-card/50">
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Add a comment
              </h3>
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Leave a comment..."
                rows={3}
                className="w-full px-3 py-2 bg-secondary border border-border rounded-lg text-foreground text-sm placeholder-muted-foreground/50 focus:border-primary/40 focus:outline-none resize-y mb-2"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleAddComment}
                  disabled={
                    !commentText.trim() || addComment.isPending
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary/15 border border-primary/30 text-primary hover:bg-primary/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {addComment.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Comment
                </button>
                {addComment.isError && (
                  <span className="text-xs text-destructive">
                    {addComment.error.message}
                  </span>
                )}
              </div>
            </div>
          </>
        )}

        {activeTab === "files" && (
          <>
            <PRFileList files={files} />
            <PRDiffViewer
              files={files}
              owner={owner}
              repo={name}
              number={number}
              comments={comments}
            />
          </>
        )}

        {activeTab === "checks" && (
          <>
            {pr.head?.sha ? (
              <PRChecks owner={owner} repo={name} sha={pr.head.sha} />
            ) : (
              <div className="text-sm text-muted-foreground text-center py-8">
                No check information available
              </div>
            )}
          </>
        )}

        {activeTab === "review" && (
          <div className="space-y-4">
            <PRReviewPanel owner={owner} repo={name} number={number} />

            {/* Show existing reviews */}
            {reviews.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Past reviews
                </h3>
                <PRTimeline reviews={reviews} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
