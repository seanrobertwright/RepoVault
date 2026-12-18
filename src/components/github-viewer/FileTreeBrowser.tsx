"use client";

import { useState, useEffect } from "react";
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ArrowLeft,
  Loader2,
  ExternalLink,
  FilePlus,
  AlertTriangle,
} from "lucide-react";

import { BranchSelector } from "@/components/editor/branch-selector";
import { CreateFileDialog } from "@/components/editor/create-file-dialog";
import { getFileIcon, formatFileSize } from "@/lib/file-utils";
import { gitHubFileUrl } from "@/lib/repo-code-address";
import { skeletonWidth } from "@/lib/skeleton-width";
import { errorMessage } from "@/lib/errors";
import type { Contents, ErrorBody, Folder as FolderContents, FolderEntry } from "@/generated/api-types";

type FileItem = FolderEntry;

/** Whether `GET /api/repos/[id]/contents` answered with a folder's entries, not a file. */
function isFolder(contents: Contents): contents is FolderContents {
  return (
    typeof contents === "object" &&
    contents !== null &&
    !Array.isArray(contents) &&
    contents.type === "directory"
  );
}

interface FileTreeBrowserProps {
  repoId: string;
  owner: string;
  name: string;
  defaultBranch?: string;
  defaultBranchError?: string;
  onFileSelect?: (path: string) => void;
  /** The folder to open first. Later changes are ignored. */
  initialPath?: string;
}

export function FileTreeBrowser({ repoId, owner, name, defaultBranch, defaultBranchError, onFileSelect, initialPath }: FileTreeBrowserProps) {
  const [currentPath, setCurrentPath] = useState(initialPath ?? "");
  const [items, setItems] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Track expanded directories for inline expansion
  const [expandedDirs, setExpandedDirs] = useState<Record<string, FileItem[]>>({});
  const [loadingDirs, setLoadingDirs] = useState<Set<string>>(new Set());
  const [showCreateFile, setShowCreateFile] = useState(false);

  const effectiveBranch = defaultBranch ?? "main";
  const branchWarning = !defaultBranch
    ? (defaultBranchError
      ? `Could not determine default branch: ${defaultBranchError}. Showing files from 'main'.`
      : "Could not determine default branch. Showing files from 'main'.")
    : null;

  if (!defaultBranch) {
    console.warn(`[FileTreeBrowser] defaultBranch not provided for ${owner}/${name}, falling back to 'main'`, defaultBranchError ?? "");
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchContents(path: string) {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (path) params.set("path", path);
        params.set("ref", effectiveBranch);
        const query = `?${params.toString()}`;
        const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/contents${query}`);
        if (!res.ok) {
          const data: ErrorBody = await res.json();
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data: Contents = await res.json();
        if (!cancelled && isFolder(data)) {
          setItems(data.items);
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, "Failed to load file tree"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchContents(currentPath);
    return () => {
      cancelled = true;
    };
  }, [repoId, effectiveBranch, currentPath]);

  const handleNavigate = (path: string) => {
    setCurrentPath(path);
    setExpandedDirs({});
  };

  const handleToggleDir = async (dirPath: string) => {
    if (expandedDirs[dirPath]) {
      // Collapse
      setExpandedDirs((prev) => {
        const next = { ...prev };
        delete next[dirPath];
        return next;
      });
      return;
    }

    // Expand: fetch contents
    setLoadingDirs((prev) => new Set(prev).add(dirPath));
    try {
      const params = new URLSearchParams();
      params.set("path", dirPath);
      params.set("ref", effectiveBranch);
      const query = `?${params.toString()}`;
      const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/contents${query}`);
      if (!res.ok) throw new Error("Failed to load");
      const data: Contents = await res.json();
      if (isFolder(data)) {
        setExpandedDirs((prev) => ({ ...prev, [dirPath]: data.items }));
      }
    } catch {
      // silently fail
    } finally {
      setLoadingDirs((prev) => {
        const next = new Set(prev);
        next.delete(dirPath);
        return next;
      });
    }
  };

  const breadcrumbs = currentPath ? currentPath.split("/") : [];

  if (loading) {
    return (
      <div className="p-6">
        <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-destructive/15 bg-card">
            <div className="h-4 w-48 bg-background rounded animate-pulse" />
          </div>
          {[...Array(10)].map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-b border-destructive/8">
              <div className="w-4 h-4 bg-background rounded animate-pulse" />
              <div
                className="h-4 bg-background rounded animate-pulse"
                style={{ width: `${skeletonWidth(i, 80, 200)}px`, animationDelay: `${i * 0.04}s` }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="px-4 py-2 border-b border-border flex items-center justify-between">
        <BranchSelector owner={owner} repo={name} currentBranch={effectiveBranch} viewType="tree" />
        <button
          onClick={() => setShowCreateFile(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-chart-5 border border-chart-5/30 rounded-md hover:bg-chart-5/10"
        >
          <FilePlus className="w-3 h-3" />
          New file
        </button>
      </div>
      {branchWarning && !loading && (
        <div className="bg-amber-900/30 border border-amber-700/50 text-amber-200 text-xs px-3 py-2 rounded flex items-center gap-2 mb-2">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          {branchWarning}
        </div>
      )}
      <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
        {/* Breadcrumb header */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-destructive/15 bg-card text-sm overflow-x-auto">
          <button
            onClick={() => handleNavigate("")}
            className={`shrink-0 font-medium transition-colors ${
              currentPath === ""
                ? "text-foreground"
                : "text-primary hover:text-primary/80"
            }`}
          >
            {name}
          </button>
          {breadcrumbs.map((segment, i) => {
            const fullPath = breadcrumbs.slice(0, i + 1).join("/");
            const isLast = i === breadcrumbs.length - 1;
            return (
              <span key={fullPath} className="flex items-center gap-1.5">
                <span className="text-muted-foreground/50">/</span>
                <button
                  onClick={() => !isLast && handleNavigate(fullPath)}
                  className={`shrink-0 transition-colors ${
                    isLast
                      ? "text-foreground font-medium"
                      : "text-primary hover:text-primary/80"
                  }`}
                >
                  {segment}
                </button>
              </span>
            );
          })}
          <a
            href={`https://github.dev/${owner}/${name}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all ml-auto shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open in github.dev
          </a>
        </div>

        {/* Back row when in subdirectory */}
        {currentPath && (
          <button
            onClick={() => {
              const parts = currentPath.split("/");
              parts.pop();
              handleNavigate(parts.join("/"));
            }}
            className="flex items-center gap-2 w-full px-4 py-2 border-b border-destructive/8 text-sm text-primary hover:bg-primary/5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            ..
          </button>
        )}

        {/* File list */}
        {items.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            This directory is empty.
          </div>
        ) : (
          <div>
            {items.map((item) => (
              <FileRow
                key={item.path}
                item={item}
                depth={0}
                expandedDirs={expandedDirs}
                loadingDirs={loadingDirs}
                onNavigate={handleNavigate}
                onToggleDir={handleToggleDir}
                onFileSelect={onFileSelect}
                owner={owner}
                repoName={name}
              />
            ))}
          </div>
        )}
      </div>
      {showCreateFile && (
        <CreateFileDialog
          owner={owner}
          repo={name}
          branch={effectiveBranch}
          currentPath={currentPath}
          onClose={() => setShowCreateFile(false)}
        />
      )}
    </div>
  );
}

function FileRow({
  item,
  depth,
  expandedDirs,
  loadingDirs,
  onNavigate,
  onToggleDir,
  onFileSelect,
  owner,
  repoName,
}: {
  item: FileItem;
  depth: number;
  expandedDirs: Record<string, FileItem[]>;
  loadingDirs: Set<string>;
  onNavigate: (path: string) => void;
  onToggleDir: (path: string) => void;
  onFileSelect?: (path: string) => void;
  owner: string;
  repoName: string;
}) {
  const isDir = item.type === "dir";
  const isExpanded = !!expandedDirs[item.path];
  const isLoading = loadingDirs.has(item.path);

  const fileInfo = getFileIcon(item.name);
  const FileIcon = isDir ? (isExpanded ? FolderOpen : Folder) : fileInfo.icon;
  const iconColor = isDir ? "var(--primary)" : fileInfo.color;

  const handleClick = () => {
    if (isDir) {
      onToggleDir(item.path);
    } else if (onFileSelect) {
      onFileSelect(item.path);
    } else {
      // Fallback: open file on GitHub when no onFileSelect provided
      window.open(
        gitHubFileUrl({ owner, repo: repoName, branch: "HEAD", path: item.path }),
        "_blank"
      );
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className="flex items-center gap-2 w-full px-4 py-2 border-b border-destructive/8 text-sm hover:bg-primary/5 transition-colors group text-left"
        style={{ paddingLeft: `${16 + depth * 20}px` }}
      >
        {/* Expand/collapse indicator for dirs */}
        {isDir ? (
          isLoading ? (
            <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin shrink-0" />
          ) : (
            <ChevronRight
              className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform ${
                isExpanded ? "rotate-90" : ""
              }`}
            />
          )
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <FileIcon className="w-4 h-4 shrink-0" style={{ color: iconColor }} />

        <span className={`truncate ${isDir ? "text-foreground font-medium" : "text-foreground/80"} group-hover:text-primary transition-colors`}>
          {item.name}
        </span>

        {!isDir && item.size > 0 && (
          <span className="ml-auto text-xs text-muted-foreground/60 shrink-0">
            {formatFileSize(item.size)}
          </span>
        )}
      </button>

      {/* Render expanded children */}
      {isExpanded && expandedDirs[item.path] && (
        <>
          {expandedDirs[item.path].map((child) => (
            <FileRow
              key={child.path}
              item={child}
              depth={depth + 1}
              expandedDirs={expandedDirs}
              loadingDirs={loadingDirs}
              onNavigate={onNavigate}
              onToggleDir={onToggleDir}
              onFileSelect={onFileSelect}
              owner={owner}
              repoName={repoName}
            />
          ))}
        </>
      )}
    </>
  );
}
