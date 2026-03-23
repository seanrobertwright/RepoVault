"use client";

import { useState } from "react";
import { parseDiff, Diff, Hunk } from "react-diff-view";
import type { ViewType } from "react-diff-view";
import "react-diff-view/style/index.css";
import { ChevronDown, ChevronRight, FileCode, MessageSquare } from "lucide-react";
import { AIReviewPanel } from "@/components/ai/ai-review-panel";
import { InlineCommentForm } from "@/components/pulls/inline-comment-form";
import { ReviewThread } from "@/components/pulls/review-thread";
import { useCreateReviewComment, useReplyToComment } from "@/hooks/use-pr";

interface PRFile {
  sha: string;
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

type ReviewComment = {
  id: number;
  body: string;
  path: string;
  line: number | null;
  side: string;
  user: { login: string; avatar_url: string } | null;
  created_at: string;
  in_reply_to_id?: number;
  diff_hunk?: string;
};

interface PRDiffViewerProps {
  files: PRFile[];
  owner?: string;
  repo?: string;
  number?: number;
  comments?: ReviewComment[];
}

function FileDiffSection({
  file,
  viewType,
  owner,
  repo,
  number,
  fileComments = [],
}: {
  file: PRFile;
  viewType: ViewType;
  owner?: string;
  repo?: string;
  number?: number;
  fileComments?: ReviewComment[];
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [commentingLine, setCommentingLine] = useState<number | null>(null);

  const canComment = !!(owner && repo && number);

  const createComment = useCreateReviewComment(
    owner ?? "",
    repo ?? "",
    number ?? 0
  );
  const replyToComment = useReplyToComment(
    owner ?? "",
    repo ?? "",
    number ?? 0
  );

  // Build thread groups: root comments keyed by id, with replies attached
  const threads: ReviewComment[][] = [];
  const rootComments = fileComments.filter((c) => !c.in_reply_to_id);
  rootComments.forEach((root) => {
    const replies = fileComments.filter((r) => r.in_reply_to_id === root.id);
    threads.push([root, ...replies]);
  });

  if (!file.patch) {
    return (
      <div id={`diff-${file.filename}`} className="border border-border rounded-xl mb-4 overflow-hidden">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full flex items-center gap-2 px-4 py-3 bg-card hover:bg-secondary transition-colors text-left"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
          <FileCode className="w-4 h-4 text-primary" />
          <span className="text-sm text-foreground font-mono flex-1 truncate">
            {file.filename}
          </span>
          {fileComments.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <MessageSquare className="w-3 h-3" />
              {fileComments.length}
            </span>
          )}
        </button>
        {!collapsed && (
          <div className="px-4 py-3 text-sm text-muted-foreground italic">
            Binary file
          </div>
        )}
      </div>
    );
  }

  const diffText = `diff --git a/${file.filename} b/${file.filename}\n--- a/${file.filename}\n+++ b/${file.filename}\n${file.patch}`;

  let parsedFiles;
  try {
    parsedFiles = parseDiff(diffText, { nearbySequences: "zip" });
  } catch {
    return (
      <div id={`diff-${file.filename}`} className="border border-border rounded-xl mb-4 p-4 text-sm text-muted-foreground">
        Could not parse diff for {file.filename}
      </div>
    );
  }

  const parsedFile = parsedFiles[0];
  if (!parsedFile) return null;

  return (
    <div id={`diff-${file.filename}`} className="border border-border rounded-xl mb-4 overflow-hidden">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center gap-2 px-4 py-3 bg-card hover:bg-secondary transition-colors text-left"
      >
        {collapsed ? (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        )}
        <FileCode className="w-4 h-4 text-primary" />
        <span className="text-sm text-foreground font-mono flex-1 truncate">
          {file.filename}
        </span>
        <span className="text-xs text-chart-5">+{file.additions}</span>
        <span className="text-xs text-destructive">-{file.deletions}</span>
        {fileComments.length > 0 && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <MessageSquare className="w-3 h-3" />
            {fileComments.length}
          </span>
        )}
      </button>

      {!collapsed && (
        <>
          <div className="cyberpunk-diff overflow-x-auto">
            <Diff
              viewType={viewType}
              diffType={parsedFile.type}
              hunks={parsedFile.hunks}
              gutterEvents={
                canComment
                  ? {
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      onClick: ({ change }: any) => {
                        if (change) {
                          const lineNum = (change.newLineNumber ?? change.lineNumber) as number | undefined;
                          if (lineNum != null) {
                            setCommentingLine(lineNum);
                          }
                        }
                      },
                    }
                  : undefined
              }
            >
              {(hunks) => hunks.map((hunk) => (
                <Hunk key={hunk.content} hunk={hunk} />
              ))}
            </Diff>
          </div>

          {/* Existing review comment threads for this file */}
          {threads.length > 0 && (
            <div className="border-t border-border px-4 py-2 space-y-2">
              <h4 className="text-xs text-muted-foreground uppercase tracking-wider">
                Review Comments
              </h4>
              {threads.map((thread) => (
                <div key={thread[0].id}>
                  {thread[0].line !== null && (
                    <div className="text-xs text-muted-foreground mb-1 font-mono">
                      Line {thread[0].line}
                    </div>
                  )}
                  <ReviewThread
                    comments={thread}
                    onReply={async (body) => {
                      await replyToComment.mutateAsync({
                        body,
                        in_reply_to: thread[0].id,
                      });
                    }}
                    isReplyPending={replyToComment.isPending}
                  />
                </div>
              ))}
            </div>
          )}

          {/* New comment form triggered by gutter click */}
          {commentingLine !== null && canComment && (
            <div className="border-t border-primary/20 px-4 py-2">
              <div className="text-xs text-muted-foreground mb-1 font-mono">
                Comment on line {commentingLine}
              </div>
              <InlineCommentForm
                onSubmit={async (body) => {
                  await createComment.mutateAsync({
                    body,
                    path: file.filename,
                    line: commentingLine,
                    side: "RIGHT",
                    commit_id: file.sha,
                  });
                  setCommentingLine(null);
                }}
                onCancel={() => setCommentingLine(null)}
                placeholder={`Comment on ${file.filename}:${commentingLine}...`}
                isPending={createComment.isPending}
              />
            </div>
          )}

          {file.patch && (
            <div className="px-4 py-2 border-t border-border">
              <AIReviewPanel filename={file.filename} diff={file.patch} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PRDiffViewer({ files, owner, repo, number, comments = [] }: PRDiffViewerProps) {
  const [viewType, setViewType] = useState<ViewType>("unified");

  if (files.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-muted-foreground">
        No file changes
      </div>
    );
  }

  return (
    <div>
      {/* View toggle */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setViewType("unified")}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            viewType === "unified"
              ? "bg-primary//15 border border-primary/30 text-primary"
              : "bg-card border border-border text-muted-foreground hover:text-foreground"
          }`}
        >
          Unified
        </button>
        <button
          onClick={() => setViewType("split")}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            viewType === "split"
              ? "bg-primary//15 border border-primary/30 text-primary"
              : "bg-card border border-border text-muted-foreground hover:text-foreground"
          }`}
        >
          Split
        </button>
      </div>

      {/* Diff files */}
      {files.map((file) => (
        <FileDiffSection
          key={file.filename}
          file={file}
          viewType={viewType}
          owner={owner}
          repo={repo}
          number={number}
          fileComments={comments.filter((c) => c.path === file.filename)}
        />
      ))}

      {/* Cyberpunk theme overrides */}
      <style jsx global>{`
        .cyberpunk-diff .diff-line {
          font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;
          font-size: 12px;
        }
        .cyberpunk-diff .diff {
          background: var(--background);
          color: var(--foreground);
        }
        .cyberpunk-diff .diff-gutter {
          background: var(--secondary);
          color: var(--muted-foreground);
          border-right: 1px solid var(--border);
        }
        .cyberpunk-diff .diff-gutter-insert {
          background: oklch(from var(--chart-5) l c h / 0.1);
          color: var(--chart-4);
        }
        .cyberpunk-diff .diff-gutter-delete {
          background: oklch(from var(--destructive) l c h / 0.1);
          color: var(--destructive);
        }
        .cyberpunk-diff .diff-code-insert {
          background: oklch(from var(--chart-5) l c h / 0.05);
        }
        .cyberpunk-diff .diff-code-delete {
          background: oklch(from var(--destructive) l c h / 0.05);
        }
        .cyberpunk-diff .diff-code-insert .diff-code-edit {
          background: oklch(from var(--chart-5) l c h / 0.2);
        }
        .cyberpunk-diff .diff-code-delete .diff-code-edit {
          background: oklch(from var(--destructive) l c h / 0.2);
        }
        .cyberpunk-diff table.diff {
          border-collapse: collapse;
          width: 100%;
        }
        .cyberpunk-diff table.diff td {
          padding: 0 8px;
          line-height: 20px;
          vertical-align: top;
        }
      `}</style>
    </div>
  );
}
