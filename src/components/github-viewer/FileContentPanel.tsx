"use client";

import { useState, useCallback } from "react";
import { useFileContent } from "@/hooks/use-file-content";
import { CodeView } from "@/components/viewer/code-view";
import { getFileIcon, formatFileSize } from "@/lib/file-utils";
import { gitHubFileUrl } from "@/lib/repo-code-address";
import { getLanguageFromPath } from "@/lib/shiki";
import { ArrowLeft, Copy, Check, ExternalLink, Download, FileQuestion } from "lucide-react";

interface FileContentPanelProps {
  owner: string;
  name: string;
  branch: string;
  filePath: string;
  onBack: () => void;
  onNavigateToDir?: (dirPath: string) => void;
}

export function FileContentPanel({
  owner,
  name,
  branch,
  filePath,
  onBack,
  onNavigateToDir,
}: FileContentPanelProps) {
  const { data, isLoading, error } = useFileContent(owner, name, filePath, branch);
  const [copied, setCopied] = useState(false);
  const [imgDimensions, setImgDimensions] = useState<{ width: number; height: number } | null>(null);

  const content = data?.content;
  const handleCopy = useCallback(async () => {
    if (!content) return;
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [content]);

  const segments = filePath.split("/");
  const githubUrl = gitHubFileUrl({ owner, repo: name, branch, path: filePath });

  // -- Breadcrumb bar --
  const breadcrumbBar = (
    <div className="sticky top-0 z-10 flex items-center gap-1 px-3 py-2 bg-background border-b border-border text-sm overflow-x-auto">
      <button
        onClick={onBack}
        className="flex-shrink-0 p-1 rounded hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Back to file tree"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>
      {segments.map((segment, i) => {
        const isLast = i === segments.length - 1;
        const pathUpTo = segments.slice(0, i + 1).join("/");
        return (
          <span key={pathUpTo} className="flex items-center gap-1 whitespace-nowrap">
            <span className="text-muted-foreground">/</span>
            {isLast ? (
              <span className="text-foreground font-medium">{segment}</span>
            ) : (
              <button
                onClick={() => onNavigateToDir?.(pathUpTo)}
                className="text-muted-foreground hover:text-primary hover:underline transition-colors"
              >
                {segment}
              </button>
            )}
          </span>
        );
      })}
    </div>
  );

  // -- Loading state --
  if (isLoading) {
    return (
      <div className="flex flex-col h-full">
        {breadcrumbBar}
        <div className="flex-1 p-4 space-y-2">
          {Array.from({ length: 18 }, (_, i) => (
            <div key={i} className="flex gap-3">
              <div className="w-8 h-4 rounded animate-pulse bg-card" />
              <div
                className="h-4 rounded animate-pulse bg-card"
                style={{ width: `${40 + ((i * 37) % 50)}%` }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // -- Error state --
  if (error || !data) {
    return (
      <div className="flex flex-col h-full">
        {breadcrumbBar}
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8">
          <FileQuestion className="w-10 h-10 text-muted-foreground" />
          <p className="text-destructive text-sm">Failed to load file content</p>
          <a
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-sm text-primary hover:underline"
          >
            View on GitHub <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  // -- File header bar --
  const { icon: FileIcon, color: iconColor } = getFileIcon(data.name);
  const language = data.type === "text" ? getLanguageFromPath(filePath) : null;

  const headerBar = (
    <div className="flex items-center justify-between px-3 py-2 bg-secondary border-b border-border text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <FileIcon className="w-4 h-4 flex-shrink-0" style={{ color: iconColor }} />
        <span className="font-semibold text-foreground truncate">{data.name}</span>
        {language && language !== "plaintext" && (
          <span className="flex-shrink-0 px-1.5 py-0.5 text-xs rounded bg-card text-muted-foreground border border-border">
            {language}
          </span>
        )}
        <span className="flex-shrink-0 text-xs text-muted-foreground">{formatFileSize(data.size)}</span>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {data.content != null && (
          <button
            onClick={handleCopy}
            className="p-1.5 rounded hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Copy file content"
          >
            {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
          </button>
        )}
        {data.htmlUrl && (
          <a
            href={data.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
            aria-label="View on GitHub"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
      </div>
    </div>
  );

  // -- Content views --
  let contentView: React.ReactNode;

  if (data.type === "text" && data.highlightedHtml) {
    contentView = (
      <>
        <CodeView html={data.highlightedHtml} lineCount={data.lineCount} />
        {data.truncated && (
          <div className="flex items-center justify-center gap-2 px-4 py-3 bg-card border-t border-border text-sm text-muted-foreground">
            <span>
              Showing 2,000 of {data.totalLineCount.toLocaleString()} lines
            </span>
            <a
              href={data.htmlUrl ?? githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary hover:underline"
            >
              View full file on GitHub <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </>
    );
  } else if (data.type === "image") {
    contentView = (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 bg-background">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={data.downloadUrl ?? ""}
          alt={data.name}
          className="max-w-full max-h-[500px] object-contain"
          onLoad={(e) => {
            const img = e.currentTarget;
            setImgDimensions({ width: img.naturalWidth, height: img.naturalHeight });
          }}
        />
        {imgDimensions && (
          <span className="text-xs text-muted-foreground">
            {imgDimensions.width} &times; {imgDimensions.height}
          </span>
        )}
      </div>
    );
  } else if (data.type === "binary") {
    contentView = (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
        <FileIcon className="w-16 h-16" style={{ color: iconColor }} />
        <span className="font-semibold text-foreground">{data.name}</span>
        <span className="text-sm text-muted-foreground">{formatFileSize(data.size)}</span>
        <p className="text-sm text-muted-foreground">Binary file &mdash; cannot be displayed as text.</p>
        <a
          href={data.downloadUrl ?? data.htmlUrl ?? githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          <Download className="w-3.5 h-3.5" /> Download file
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <style>{`@keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }`}</style>
      {breadcrumbBar}
      {headerBar}
      <div
        key={filePath}
        className="flex-1 flex flex-col min-h-0 overflow-auto"
        style={{ animation: "fadeIn 150ms ease-out" }}
      >
        {contentView}
      </div>
    </div>
  );
}
