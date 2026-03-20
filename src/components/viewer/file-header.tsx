"use client";

import Link from "next/link";
import { FileCode, Download, ExternalLink, History } from "lucide-react";

interface FileHeaderProps {
  path: string;
  size: number;
  lineCount: number;
  language: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
  owner: string;
  repo: string;
  branch: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileHeader({
  path,
  size,
  lineCount,
  language,
  downloadUrl,
  htmlUrl,
  owner,
  repo,
  branch,
}: FileHeaderProps) {
  const filename = path.split("/").pop() || path;

  return (
    <div className="flex items-center justify-between px-4 py-3 border border-[var(--border-color)] rounded-t-lg bg-[var(--background-secondary)]">
      <div className="flex items-center gap-3">
        <FileCode className="w-4 h-4 text-neon-cyan" />
        <span className="font-mono text-sm text-foreground">{filename}</span>
        <span className="text-xs text-foreground-muted">
          {lineCount} lines | {formatSize(size)} | {language}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link
          href={`/${owner}/${repo}/commits?path=${encodeURIComponent(path)}`}
          className="p-1.5 rounded hover:bg-[var(--background-card)] text-foreground-muted hover:text-neon-cyan transition-colors"
          title="View file history"
        >
          <History className="w-4 h-4" />
        </Link>
        {downloadUrl && (
          <a
            href={downloadUrl}
            className="p-1.5 rounded hover:bg-[var(--background-card)] text-foreground-muted hover:text-neon-green transition-colors"
            title="Download"
            download
          >
            <Download className="w-4 h-4" />
          </a>
        )}
        {htmlUrl && (
          <a
            href={htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded hover:bg-[var(--background-card)] text-foreground-muted hover:text-neon-pink transition-colors"
            title="View on GitHub"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
      </div>
    </div>
  );
}
