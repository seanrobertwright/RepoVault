"use client";

import { useState } from "react";
import { ArrowLeft, RefreshCw, Tag, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useIssueDetail, useIssueComments, useUpdateIssue, useLabels } from "@/hooks/use-issues";
import { IssueComment } from "./issue-comment";
import { IssueStatusBadge } from "./issue-status-badge";
import { LabelBadge } from "./label-badge";
import { CommentForm } from "./comment-form";
import { FollowUserButton } from "@/components/user-vault/follow-user-button";

interface IssueDetailProps {
  owner: string;
  name: string;
  number: number;
  onBack: () => void;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

export function IssueDetail({ owner, name, number, onBack, onRateLimitUpdate }: IssueDetailProps) {
  const { data: issue, isLoading: issueLoading, error: issueError, refetch: refetchIssue } = useIssueDetail(owner, name, number);
  const { data: commentsData, isLoading: commentsLoading, refetch: refetchComments } = useIssueComments(owner, name, number);
  const updateIssue = useUpdateIssue(owner, name, number);
  const { data: repoLabels } = useLabels(owner, name);
  const [showLabelDropdown, setShowLabelDropdown] = useState(false);

  const comments = Array.isArray(commentsData) ? commentsData : commentsData?.items ?? [];
  const isLoading = issueLoading || commentsLoading;

  const handleToggleState = () => {
    if (!issue) return;
    const newState = issue.state === "open" ? "closed" : "open";
    updateIssue.mutate(
      { state: newState, ...(newState === "closed" ? { state_reason: "completed" } : {}) },
      {
        onSuccess: () => {
          refetchIssue();
        },
      }
    );
  };

  const handleAddLabel = (labelName: string) => {
    if (!issue) return;
    const currentLabels = (issue.labels || []).map((l: { name: string }) => l.name);
    if (currentLabels.includes(labelName)) return;
    updateIssue.mutate(
      { labels: [...currentLabels, labelName] },
      {
        onSuccess: () => {
          refetchIssue();
          setShowLabelDropdown(false);
        },
      }
    );
  };

  const handleRemoveLabel = (labelName: string) => {
    if (!issue) return;
    const currentLabels = (issue.labels || []).map((l: { name: string }) => l.name);
    updateIssue.mutate(
      { labels: currentLabels.filter((n: string) => n !== labelName) },
      {
        onSuccess: () => {
          refetchIssue();
        },
      }
    );
  };

  // Loading skeleton
  if (isLoading && !issue) {
    return (
      <div className="p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 bg-card rounded animate-pulse" />
          <div className="h-5 bg-card rounded animate-pulse flex-1" />
        </div>
        <div className="h-8 bg-card rounded animate-pulse w-3/4" />
        <div className="h-40 bg-card rounded animate-pulse" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 bg-card rounded animate-pulse" style={{ animationDelay: `${i * 0.1}s` }} />
        ))}
      </div>
    );
  }

  // Error state
  if (issueError) {
    return (
      <div className="p-6">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to issues
        </button>
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          <p>Failed to load issue #{number}</p>
          <button
            onClick={() => { refetchIssue(); refetchComments(); }}
            className="mt-2 flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!issue) return null;

  const issueLabels: Array<{ name: string; color: string }> = issue.labels || [];
  const availableLabels = (repoLabels?.items || repoLabels || []).filter(
    (l: { name: string }) => !issueLabels.some((il) => il.name === l.name)
  );

  return (
    <div className="flex flex-col h-full">
      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto p-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to issues
          </button>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">#{number}</span>
            <IssueStatusBadge state={issue.state} stateReason={issue.state_reason} />
          </div>
        </div>

        {/* Title */}
        <h2 className="text-xl font-bold text-foreground mb-3 leading-tight">
          {issue.title}
        </h2>

        {/* Author */}
        {issue.user && (
          <div className="flex items-center gap-2 mb-3">
            {issue.user.avatar_url && (
              <img
                src={issue.user.avatar_url}
                alt={issue.user.login}
                className="w-5 h-5 rounded-full border border-border"
              />
            )}
            <span className="text-sm text-muted-foreground">{issue.user.login}</span>
            <FollowUserButton login={issue.user.login} />
          </div>
        )}

        {/* Labels */}
        {issueLabels.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {issueLabels.map((label: { name: string; color: string }) => (
              <span key={label.name} className="inline-flex items-center gap-1 group">
                <LabelBadge name={label.name} color={label.color} />
                <button
                  onClick={() => handleRemoveLabel(label.name)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                  title={`Remove ${label.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Issue body */}
        {issue.body && (
          <div className="prose prose-sm prose-invert max-w-none overflow-x-auto break-words text-foreground/90 [&_a]:text-primary [&_a:hover]:text-primary/80 [&_code]:bg-card [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-destructive [&_code]:break-all [&_pre]:bg-card [&_pre]:border [&_pre]:border-border [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_blockquote]:border-l-[#2a2a3a] [&_hr]:border-border [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:px-3 [&_th]:py-1 [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-1 [&_img]:max-w-full [&_img]:rounded mb-6 pb-6 border-b border-border">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {issue.body}
            </ReactMarkdown>
          </div>
        )}

        {/* Comments */}
        <div className="mb-4">
          <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
            Comments ({comments.length})
          </h3>
          {comments.length === 0 ? (
            <p className="text-sm text-muted-foreground/60 py-4">No comments yet.</p>
          ) : (
            <div>
              {comments.map((comment: { id: number; body: string; user: { login: string; avatar_url: string }; author_association?: string; created_at: string; reactions?: Record<string, number> }) => (
                <IssueComment key={comment.id} comment={comment} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interaction bar - pinned at bottom */}
      <div className="shrink-0 border-t border-border p-4 bg-background/80 backdrop-blur-sm">
        {/* Comment form */}
        <CommentForm
          owner={owner}
          repo={name}
          number={number}
          onCommentCreated={() => refetchComments()}
        />

        {/* Action buttons */}
        <div className="flex items-center gap-2 mt-3">
          {/* Close/Reopen */}
          <button
            onClick={handleToggleState}
            disabled={updateIssue.isPending}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
              issue.state === "open"
                ? "bg-ring/10 border-ring/30 text-ring hover:bg-ring/20"
                : "bg-chart-5/10 border-chart-5/30 text-chart-5 hover:bg-chart-5/20"
            }`}
          >
            {updateIssue.isPending
              ? "Updating..."
              : issue.state === "open"
              ? "Close issue"
              : "Reopen issue"}
          </button>

          {/* Add label */}
          <div className="relative">
            <button
              onClick={() => setShowLabelDropdown(!showLabelDropdown)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border text-muted-foreground hover:text-foreground hover:border-primary/30 transition-all"
            >
              <Tag className="w-3 h-3" />
              Add label
            </button>
            {showLabelDropdown && availableLabels.length > 0 && (
              <div className="absolute bottom-full left-0 mb-2 w-56 max-h-48 overflow-y-auto bg-card border border-border rounded-xl p-2 shadow-lg z-20">
                {availableLabels.map((label: { name: string; color: string }) => (
                  <button
                    key={label.name}
                    onClick={() => handleAddLabel(label.name)}
                    className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-left rounded-lg hover:bg-primary/5 transition-colors"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: `#${label.color}` }}
                    />
                    <span className="truncate text-foreground">{label.name}</span>
                  </button>
                ))}
              </div>
            )}
            {showLabelDropdown && availableLabels.length === 0 && (
              <div className="absolute bottom-full left-0 mb-2 w-48 bg-card border border-border rounded-xl p-3 shadow-lg z-20">
                <p className="text-xs text-muted-foreground">No more labels available</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
