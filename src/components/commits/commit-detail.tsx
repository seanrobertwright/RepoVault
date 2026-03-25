"use client";

import { useState, useRef } from "react";
import { parseDiff, Diff, Hunk } from "react-diff-view";
import "react-diff-view/style/index.css";

const diffStyles = `
.commit-diff table.diff-unified {
  background: var(--card);
  color: var(--foreground);
  font-size: 0.8125rem;
  line-height: 1.5;
  width: 100%;
  border-collapse: collapse;
}
.commit-diff .diff-gutter {
  color: var(--muted-foreground);
  padding: 0 8px;
  min-width: 50px;
  user-select: none;
  text-align: right;
  vertical-align: top;
}
.commit-diff .diff-code-insert {
  background: rgba(34, 197, 94, 0.15);
}
.commit-diff .diff-gutter-insert {
  background: rgba(34, 197, 94, 0.1);
  color: rgb(74, 222, 128);
}
.commit-diff .diff-code-delete {
  background: rgba(239, 68, 68, 0.15);
}
.commit-diff .diff-gutter-delete {
  background: rgba(239, 68, 68, 0.1);
  color: rgb(248, 113, 113);
}
.commit-diff .diff-hunk-header td {
  background: var(--secondary);
  color: var(--muted-foreground);
  padding: 4px 10px;
  font-size: 0.75rem;
}
.commit-diff .diff-code {
  padding: 0 12px;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: var(--font-mono, ui-monospace, monospace);
}
`;
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FileCode,
  GitCommit,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import {
  useCommitDetail,
  type CommitFile,
} from "@/hooks/use-commit-detail";

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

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

function statusLabel(status: string): string {
  switch (status) {
    case "added":
      return "A";
    case "removed":
      return "D";
    case "renamed":
      return "R";
    case "copied":
      return "C";
    default:
      return "M";
  }
}

function statusColor(status: string): string {
  switch (status) {
    case "added":
      return "text-chart-5";
    case "removed":
      return "text-destructive";
    case "renamed":
      return "text-chart-4";
    default:
      return "text-primary";
  }
}

/* ------------------------------------------------------------------ */
/* FileDiff                                                           */
/* ------------------------------------------------------------------ */

function FileDiff({ file }: { file: CommitFile }) {
  const [collapsed, setCollapsed] = useState(false);

  if (!file.patch) {
    return (
      <div
        id={`diff-${file.filename}`}
        className="border border-border rounded-xl mb-3 overflow-hidden"
      >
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
          <span
            className={`text-xs font-mono font-bold ${statusColor(file.status)}`}
          >
            {statusLabel(file.status)}
          </span>
        </button>
        {!collapsed && (
          <div className="px-4 py-3 text-sm text-muted-foreground italic">
            Binary file or content too large to display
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
      <div
        id={`diff-${file.filename}`}
        className="border border-border rounded-xl mb-3 p-4 text-sm text-muted-foreground"
      >
        Could not parse diff for {file.filename}
      </div>
    );
  }

  const parsedFile = parsedFiles[0];
  if (!parsedFile) return null;

  return (
    <div
      id={`diff-${file.filename}`}
      className="border border-border rounded-xl mb-3 overflow-hidden"
    >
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
        <span
          className={`text-xs font-mono font-bold ml-1 ${statusColor(file.status)}`}
        >
          {statusLabel(file.status)}
        </span>
      </button>

      {!collapsed && (
        <div className="commit-diff overflow-x-auto">
          <style dangerouslySetInnerHTML={{ __html: diffStyles }} />
          <Diff
            viewType="unified"
            diffType={parsedFile.type}
            hunks={parsedFile.hunks}
          >
            {(hunks) =>
              hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)
            }
          </Diff>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CommitDetail                                                       */
/* ------------------------------------------------------------------ */

interface CommitDetailProps {
  owner: string;
  name: string;
  sha: string;
  onBack: () => void;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

export function CommitDetail({
  owner,
  name,
  sha,
  onBack,
  onRateLimitUpdate,
}: CommitDetailProps) {
  const { data: commit, isLoading, error, refetch } = useCommitDetail(
    owner,
    name,
    sha,
    { onRateLimitUpdate }
  );
  const fileListRef = useRef<HTMLDivElement>(null);

  const scrollToFile = (filename: string) => {
    const el = document.getElementById(`diff-${filename}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* Loading skeleton */
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 px-4 py-4">
        {/* Back button skeleton */}
        <div className="h-8 w-36 bg-card rounded animate-pulse" />
        {/* Header skeleton */}
        <div className="h-6 w-full bg-card rounded animate-pulse" />
        <div className="h-4 w-2/3 bg-card rounded animate-pulse" />
        {/* Stats skeleton */}
        <div className="h-10 w-full bg-card rounded animate-pulse mt-2" />
        {/* File skeletons */}
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-12 bg-card rounded animate-pulse"
            style={{ animationDelay: `${i * 0.1}s` }}
          />
        ))}
      </div>
    );
  }

  /* Error state */
  if (error || !commit) {
    return (
      <div className="px-4 py-4">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to commits
        </button>
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div className="flex-1">
            <p>{error?.message || "Failed to load commit"}</p>
            <button
              onClick={() => refetch()}
              className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 mt-2 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const messageLines = commit.message.split("\n");
  const title = messageLines[0];
  const body = messageLines.slice(1).join("\n").trim();
  const showCommitter =
    commit.committer.login &&
    commit.committer.login !== commit.author.login;

  return (
    <div className="flex flex-col">
      {/* Back button */}
      <div className="px-4 pt-3 pb-2 border-b border-border">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to commits
        </button>
      </div>

      {/* Commit header */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-start gap-2 mb-2">
          <GitCommit className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-foreground leading-snug">
              {title}
            </h3>
            {body && (
              <pre className="text-xs text-muted-foreground mt-2 whitespace-pre-wrap font-mono leading-relaxed">
                {body}
              </pre>
            )}
          </div>
        </div>

        {/* SHA */}
        <div className="text-xs text-primary font-mono">
          {commit.sha.slice(0, 7)}
        </div>
      </div>

      {/* Author info */}
      <div className="px-4 py-2 border-b border-border flex items-center gap-2">
        {commit.author.avatar_url && (
          <img
            src={commit.author.avatar_url}
            alt={commit.author.name || "Author"}
            className="w-5 h-5 rounded-full"
          />
        )}
        <span className="text-xs text-foreground font-medium">
          {commit.author.login || commit.author.name}
        </span>
        {commit.author.date && (
          <span className="text-xs text-muted-foreground">
            committed {timeAgo(commit.author.date)}
          </span>
        )}
        {showCommitter && (
          <span className="text-xs text-muted-foreground">
            (committer: {commit.committer.login || commit.committer.name})
          </span>
        )}
      </div>

      {/* Stats summary */}
      {commit.stats && (
        <div className="px-4 py-2 border-b border-border flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {commit.files.length} file{commit.files.length !== 1 ? "s" : ""}{" "}
            changed
          </span>
          <span className="text-xs text-chart-5 font-medium">
            +{commit.stats.additions}
          </span>
          <span className="text-xs text-destructive font-medium">
            -{commit.stats.deletions}
          </span>
        </div>
      )}

      {/* File list (clickable to scroll) */}
      {commit.files.length > 0 && (
        <div
          ref={fileListRef}
          className="px-4 py-2 border-b border-border"
        >
          <div className="flex flex-wrap gap-1">
            {commit.files.map((file) => (
              <button
                key={file.filename}
                onClick={() => scrollToFile(file.filename)}
                className="text-xs font-mono text-primary/80 hover:text-primary bg-primary/5 hover:bg-primary/10 px-2 py-0.5 rounded transition-colors truncate max-w-full"
                title={file.filename}
              >
                <span className={`mr-1 font-bold ${statusColor(file.status)}`}>
                  {statusLabel(file.status)}
                </span>
                {file.filename.split("/").pop()}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* File diffs */}
      <div className="px-4 py-3">
        {commit.files.map((file) => (
          <FileDiff key={file.filename} file={file} />
        ))}
      </div>

      {/* Cyberpunk diff theme overrides (matches PR diff viewer) */}
      <style jsx global>{`
        .commit-diff .diff-line {
          font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;
          font-size: 12px;
        }
        .commit-diff .diff {
          background: var(--background);
          color: var(--foreground);
        }
        .commit-diff .diff-gutter {
          background: var(--secondary);
          color: var(--muted-foreground);
          border-right: 1px solid var(--border);
        }
        .commit-diff .diff-gutter-insert {
          background: oklch(from var(--chart-5) l c h / 0.1);
          color: var(--chart-4);
        }
        .commit-diff .diff-gutter-delete {
          background: oklch(from var(--destructive) l c h / 0.1);
          color: var(--destructive);
        }
        .commit-diff .diff-code-insert {
          background: oklch(from var(--chart-5) l c h / 0.05);
        }
        .commit-diff .diff-code-delete {
          background: oklch(from var(--destructive) l c h / 0.05);
        }
        .commit-diff .diff-code-insert .diff-code-edit {
          background: oklch(from var(--chart-5) l c h / 0.2);
        }
        .commit-diff .diff-code-delete .diff-code-edit {
          background: oklch(from var(--destructive) l c h / 0.2);
        }
        .commit-diff table.diff {
          border-collapse: collapse;
          width: 100%;
        }
        .commit-diff table.diff td {
          padding: 0 8px;
          line-height: 20px;
          vertical-align: top;
        }
      `}</style>
    </div>
  );
}
