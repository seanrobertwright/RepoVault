"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Folder,
  FolderOpen,
  File,
  FileText,
  FileCode,
  FileJson,
  FileImage,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Loader2,
  ExternalLink,
  FilePlus,
  AlertTriangle,
} from "lucide-react";

import { BranchSelector } from "@/components/editor/branch-selector";
import { CreateFileDialog } from "@/components/editor/create-file-dialog";

interface FileItem {
  name: string;
  path: string;
  type: "file" | "dir";
  size: number;
}

interface FileTreeBrowserProps {
  repoId: string;
  owner: string;
  name: string;
  defaultBranch?: string;
  defaultBranchError?: string;
}

// File extension to icon/color mapping
const fileIconMap: Record<string, { icon: typeof File; color: string }> = {
  ts: { icon: FileCode, color: "#3178c6" },
  tsx: { icon: FileCode, color: "#3178c6" },
  js: { icon: FileCode, color: "#f1e05a" },
  jsx: { icon: FileCode, color: "#f1e05a" },
  py: { icon: FileCode, color: "#3572A5" },
  rs: { icon: FileCode, color: "#dea584" },
  go: { icon: FileCode, color: "#00ADD8" },
  java: { icon: FileCode, color: "#b07219" },
  rb: { icon: FileCode, color: "#701516" },
  json: { icon: FileJson, color: "#8888aa" },
  md: { icon: FileText, color: "#00f0ff" },
  mdx: { icon: FileText, color: "#00f0ff" },
  txt: { icon: FileText, color: "#8888aa" },
  yml: { icon: FileCode, color: "#cb171e" },
  yaml: { icon: FileCode, color: "#cb171e" },
  toml: { icon: FileCode, color: "#9c4221" },
  css: { icon: FileCode, color: "#563d7c" },
  scss: { icon: FileCode, color: "#c6538c" },
  html: { icon: FileCode, color: "#e34c26" },
  svg: { icon: FileImage, color: "#ff9900" },
  png: { icon: FileImage, color: "#8888aa" },
  jpg: { icon: FileImage, color: "#8888aa" },
  jpeg: { icon: FileImage, color: "#8888aa" },
  gif: { icon: FileImage, color: "#8888aa" },
  webp: { icon: FileImage, color: "#8888aa" },
  sh: { icon: FileCode, color: "#89e051" },
  bash: { icon: FileCode, color: "#89e051" },
  dockerfile: { icon: FileCode, color: "#384d54" },
  lock: { icon: File, color: "#8888aa" },
};

function getFileIcon(filename: string): { icon: typeof File; color: string } {
  const lower = filename.toLowerCase();
  if (lower === "dockerfile") return fileIconMap.dockerfile;

  const ext = lower.split(".").pop() || "";
  return fileIconMap[ext] || { icon: File, color: "#8888aa" };
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileTreeBrowser({ repoId, owner, name, defaultBranch, defaultBranchError }: FileTreeBrowserProps) {
  const [currentPath, setCurrentPath] = useState("");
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

  const fetchContents = useCallback(
    async (path: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (path) params.set("path", path);
        params.set("ref", effectiveBranch);
        const query = `?${params.toString()}`;
        const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/contents${query}`);
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        if (data.type === "directory") {
          setItems(data.items);
        }
      } catch (err: any) {
        setError(err.message || "Failed to load file tree");
      } finally {
        setLoading(false);
      }
    },
    [repoId, effectiveBranch]
  );

  useEffect(() => {
    fetchContents(currentPath);
  }, [currentPath, fetchContents]);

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
      const data = await res.json();
      if (data.type === "directory") {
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
        <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#ff2d95]/15 bg-[#16162a]">
            <div className="h-4 w-48 bg-[#0a0a14] rounded animate-pulse" />
          </div>
          {[...Array(10)].map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-b border-[#ff2d95]/8">
              <div className="w-4 h-4 bg-[#0a0a14] rounded animate-pulse" />
              <div
                className="h-4 bg-[#0a0a14] rounded animate-pulse"
                style={{ width: `${80 + Math.random() * 120}px`, animationDelay: `${i * 0.04}s` }}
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
        <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="px-4 py-2 border-b border-[#2a2a3a] flex items-center justify-between">
        <BranchSelector owner={owner} repo={name} currentBranch={effectiveBranch} viewType="tree" />
        <button
          onClick={() => setShowCreateFile(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#39ff14] border border-[#39ff14]/30 rounded-md hover:bg-[#39ff14]/10"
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
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl overflow-hidden">
        {/* Breadcrumb header */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-[#ff2d95]/15 bg-[#16162a] text-sm overflow-x-auto">
          <button
            onClick={() => handleNavigate("")}
            className={`shrink-0 font-medium transition-colors ${
              currentPath === ""
                ? "text-[#e0e0ff]"
                : "text-[#00f0ff] hover:text-[#00f0ff]/80"
            }`}
          >
            {name}
          </button>
          {breadcrumbs.map((segment, i) => {
            const fullPath = breadcrumbs.slice(0, i + 1).join("/");
            const isLast = i === breadcrumbs.length - 1;
            return (
              <span key={fullPath} className="flex items-center gap-1.5">
                <span className="text-[#8888aa]/50">/</span>
                <button
                  onClick={() => !isLast && handleNavigate(fullPath)}
                  className={`shrink-0 transition-colors ${
                    isLast
                      ? "text-[#e0e0ff] font-medium"
                      : "text-[#00f0ff] hover:text-[#00f0ff]/80"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-all ml-auto shrink-0"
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
            className="flex items-center gap-2 w-full px-4 py-2 border-b border-[#ff2d95]/8 text-sm text-[#00f0ff] hover:bg-[#00f0ff]/5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            ..
          </button>
        )}

        {/* File list */}
        {items.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-[#8888aa]">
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
  owner,
  repoName,
}: {
  item: FileItem;
  depth: number;
  expandedDirs: Record<string, FileItem[]>;
  loadingDirs: Set<string>;
  onNavigate: (path: string) => void;
  onToggleDir: (path: string) => void;
  owner: string;
  repoName: string;
}) {
  const isDir = item.type === "dir";
  const isExpanded = !!expandedDirs[item.path];
  const isLoading = loadingDirs.has(item.path);

  const fileInfo = getFileIcon(item.name);
  const FileIcon = isDir ? (isExpanded ? FolderOpen : Folder) : fileInfo.icon;
  const iconColor = isDir ? "#00f0ff" : fileInfo.color;

  const handleClick = () => {
    if (isDir) {
      onToggleDir(item.path);
    } else {
      // Open file on GitHub
      window.open(
        `https://github.com/${owner}/${repoName}/blob/HEAD/${item.path}`,
        "_blank"
      );
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className="flex items-center gap-2 w-full px-4 py-2 border-b border-[#ff2d95]/8 text-sm hover:bg-[#00f0ff]/5 transition-colors group text-left"
        style={{ paddingLeft: `${16 + depth * 20}px` }}
      >
        {/* Expand/collapse indicator for dirs */}
        {isDir ? (
          isLoading ? (
            <Loader2 className="w-3.5 h-3.5 text-[#8888aa] animate-spin shrink-0" />
          ) : (
            <ChevronRight
              className={`w-3.5 h-3.5 text-[#8888aa] shrink-0 transition-transform ${
                isExpanded ? "rotate-90" : ""
              }`}
            />
          )
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <FileIcon className="w-4 h-4 shrink-0" style={{ color: iconColor }} />

        <span className={`truncate ${isDir ? "text-[#e0e0ff] font-medium" : "text-[#e0e0ff]/80"} group-hover:text-[#00f0ff] transition-colors`}>
          {item.name}
        </span>

        {!isDir && item.size > 0 && (
          <span className="ml-auto text-xs text-[#8888aa]/60 shrink-0">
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
              owner={owner}
              repoName={repoName}
            />
          ))}
        </>
      )}
    </>
  );
}
