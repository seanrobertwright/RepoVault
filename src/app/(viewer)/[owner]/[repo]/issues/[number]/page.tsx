"use client";

import { useState, use } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { AITriagePanel } from "@/components/ai/ai-triage-panel";
import { useIssueDetail, useIssueComments, useUpdateIssue } from "@/hooks/use-issues";
import { IssueStatusBadge } from "@/components/issues/issue-status-badge";
import { LabelBadge } from "@/components/issues/label-badge";
import { MilestoneBadge } from "@/components/issues/milestone-badge";
import { IssueComment } from "@/components/issues/issue-comment";
import { CommentForm } from "@/components/issues/comment-form";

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

export default function IssueDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; number: string }>;
}) {
  const { owner, repo, number: numberStr } = use(params);
  const issueNumber = parseInt(numberStr, 10);
  const { data: issue, isLoading: issueLoading } = useIssueDetail(owner, repo, issueNumber);
  const { data: commentsRaw, isLoading: commentsLoading } = useIssueComments(owner, repo, issueNumber);
  const comments = Array.isArray(commentsRaw) ? commentsRaw : (commentsRaw?.items ?? []);
  const updateMutation = useUpdateIssue(owner, repo, issueNumber);
  const [showCloseDropdown, setShowCloseDropdown] = useState(false);

  const handleClose = async (reason?: string) => {
    setShowCloseDropdown(false);
    await updateMutation.mutateAsync({
      state: "closed",
      state_reason: reason || "completed",
    });
  };

  const handleReopen = async () => {
    await updateMutation.mutateAsync({
      state: "open",
    });
  };

  if (issueLoading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="h-8 w-3/4 bg-card rounded animate-pulse" />
        <div className="h-4 w-1/3 bg-card rounded animate-pulse" />
        <div className="h-64 bg-card rounded-xl animate-pulse mt-4" />
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="bg-destructive//10 border border-destructive/30 rounded-xl p-6 text-sm text-destructive">
        Issue not found
      </div>
    );
  }

  return (
    <div>
      {/* Back link */}
      <Link
        href={`/${owner}/${repo}/issues`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to issues
      </Link>

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground mb-2">
          {issue.title}{" "}
          <span className="text-muted-foreground font-normal">#{issue.number}</span>
        </h1>
        <div className="flex items-center gap-3 flex-wrap">
          <IssueStatusBadge
            state={issue.state}
            stateReason={issue.state_reason ?? undefined}
          />
          <span className="text-sm text-muted-foreground">
            {issue.user.login} opened this issue {timeAgo(issue.created_at)}
          </span>
          {issue.closed_at && (
            <span className="text-sm text-muted-foreground">
              &middot; Closed {timeAgo(issue.closed_at)}
            </span>
          )}
        </div>
      </div>

      {/* Main content + sidebar */}
      <div className="flex gap-6 flex-col lg:flex-row">
        {/* Main column */}
        <div className="flex-1 min-w-0">
          {/* Issue body */}
          {issue.body && (
            <div className="bg-secondary border border-border rounded-xl p-6 mb-6">
              <div className="prose prose-sm prose-invert max-w-none overflow-x-auto break-words text-foreground/90 [&_a]:text-primary [&_a:hover]:text-primary/80 [&_code]:bg-card [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-destructive [&_code]:break-all [&_pre]:bg-card [&_pre]:border [&_pre]:border-border [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_blockquote]:border-l-[#2a2a3a] [&_hr]:border-border [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:px-3 [&_th]:py-1 [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-1 [&_img]:max-w-full [&_img]:rounded">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {issue.body}
                </ReactMarkdown>
              </div>
            </div>
          )}

          {/* Comments */}
          {commentsLoading ? (
            <div className="flex flex-col gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 bg-card rounded-xl animate-pulse"
                  style={{ animationDelay: `${i * 0.1}s` }}
                />
              ))}
            </div>
          ) : comments.length > 0 ? (
            <div className="mb-6">
              <h2 className="text-sm font-medium text-muted-foreground mb-3">
                {comments.length} comment{comments.length !== 1 ? "s" : ""}
              </h2>
              <div className="bg-secondary border border-border rounded-xl px-4">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {comments.map((comment: any, idx: number) => (
                  <IssueComment key={comment.id ?? idx} comment={comment} />
                ))}
              </div>
            </div>
          ) : null}

          {/* Comment form */}
          <div className="mb-6">
            <CommentForm
              owner={owner}
              repo={repo}
              number={issueNumber}
              onCommentCreated={() => {}}
            />
          </div>

          {/* Close/Reopen button */}
          <div className="flex items-center gap-2">
            {issue.state === "open" ? (
              <div className="relative">
                <div className="flex">
                  <button
                    onClick={() => handleClose("completed")}
                    disabled={updateMutation.isPending}
                    className="px-4 py-2 text-sm font-medium rounded-l-lg bg-destructive//10 border border-destructive/30 text-destructive hover:bg-destructive//20 transition-all disabled:opacity-50"
                  >
                    {updateMutation.isPending ? "Closing..." : "Close issue"}
                  </button>
                  <button
                    onClick={() => setShowCloseDropdown(!showCloseDropdown)}
                    disabled={updateMutation.isPending}
                    className="px-2 py-2 text-sm rounded-r-lg bg-destructive//10 border border-l-0 border-destructive/30 text-destructive hover:bg-destructive//20 transition-all disabled:opacity-50"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
                {showCloseDropdown && (
                  <div className="absolute bottom-full mb-1 left-0 bg-card border border-border rounded-lg shadow-lg z-10 py-1 w-48">
                    <button
                      onClick={() => handleClose("completed")}
                      className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                    >
                      Close as completed
                    </button>
                    <button
                      onClick={() => handleClose("not_planned")}
                      className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                    >
                      Close as not planned
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={handleReopen}
                disabled={updateMutation.isPending}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-chart-5//10 border border-chart-5/30 text-chart-5 hover:bg-chart-5//20 transition-all disabled:opacity-50"
              >
                {updateMutation.isPending ? "Reopening..." : "Reopen issue"}
              </button>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div className="w-full lg:w-[250px] flex-shrink-0">
          <div className="flex flex-col gap-5">
            {/* Labels */}
            <div>
              <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                Labels
              </h3>
              {issue.labels.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {issue.labels.map((label: { name: string; color: string }) => (
                    <LabelBadge
                      key={label.name}
                      name={label.name}
                      color={label.color}
                    />
                  ))}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground/50">None yet</span>
              )}
            </div>

            {/* Milestone */}
            {issue.milestone && (
              <div>
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  Milestone
                </h3>
                <MilestoneBadge
                  title={issue.milestone.title}
                  openIssues={issue.milestone.open_issues}
                  closedIssues={issue.milestone.closed_issues}
                />
              </div>
            )}

            {/* Assignees */}
            <div>
              <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                Assignees
              </h3>
              {issue.assignees && issue.assignees.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {issue.assignees.map((assignee: { login: string; avatar_url: string }) => (
                    <div
                      key={assignee.login}
                      className="flex items-center gap-2"
                    >
                      <img
                        src={assignee.avatar_url}
                        alt={assignee.login}
                        className="w-5 h-5 rounded-full border border-border"
                      />
                      <span className="text-sm text-foreground">
                        {assignee.login}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground/50">
                  No one assigned
                </span>
              )}
            </div>

            {/* AI Triage */}
            <div>
              <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                AI Triage
              </h3>
              <AITriagePanel
                title={issue.title}
                body={issue.body || ""}
                existingLabels={issue.labels.map((label: { name: string }) => label.name)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
