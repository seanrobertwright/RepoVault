"use client";

import { useState, useEffect } from "react";
import {
  Folder,
  File,
  FileCode,
  FileText,
  FileImage,
  FileJson,
  ChevronRight,
  ArrowLeft,
  Loader2,
} from "lucide-react";

interface FileEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  size?: number;
  sha: string;
  download_url?: string | null;
}

interface FileTreeProps {
  repoId: string;
  owner: string;
  repoName: string;
}

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "ts":
    case "tsx":
    case "js":
    case "jsx":
    case "py":
    case "rb":
    case "go":
    case "rs":
    case "java":
    case "c":
    case "cpp":
    case "h":
    case "cs":
    case "php":
    case "swift":
    case "kt":
    case "sh":
    case "bash":
    case "zsh":
      return <FileCode className="w-4 h-4 text-[#00f0ff]" />;
    case "md":
    case "txt":
    case "rst":
    case "doc":
    case "docx":
      return <FileText className="w-4 h-4 text-[#b44dff]" />;
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "svg":
    case "webp":
    case "ico":
      return <FileImage className="w-4 h-4 text-[#ff2d95]" />;
    case "json":
    case "yaml":
    case "yml":
    case "toml":
    case "xml":
      return <FileJson className="w-4 h-4 text-[#39ff14]" />;
    default:
      return <File className="w-4 h-4 text-[#8888aa]" />;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileTree({ repoId, owner, repoName }: FileTreeProps) {
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [viewingFile, setViewingFile] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  useEffect(() => {
    fetchContents(currentPath);
  }, [currentPath, repoId]);

  async function fetchContents(path: string) {
    setLoading(true);
    setError(null);
    setFileContent(null);
    setViewingFile(null);
    try {
      const res = await fetch(
        `/api/repos/${repoId}/contents?path=${encodeURIComponent(path)}`
      );
      if (!res.ok) throw new Error("Failed to fetch contents");
      const data = await res.json();

      if (Array.isArray(data)) {
        // Sort: directories first, then files, alphabetically
        const sorted = data.sort((a: FileEntry, b: FileEntry) => {
          if (a.type === "dir" && b.type !== "dir") return -1;
          if (a.type !== "dir" && b.type === "dir") return 1;
          return a.name.localeCompare(b.name);
        });
        setEntries(sorted);
      } else {
        // Single file response
        setEntries([]);
      }
    } catch (err) {
      setError("Failed to load directory contents");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleFileClick(entry: FileEntry) {
    if (entry.type === "dir") {
      setCurrentPath(entry.path);
      return;
    }

    // Load file content
    setFileLoading(true);
    setViewingFile(entry.path);
    try {
      const res = await fetch(
        `/api/repos/${repoId}/contents?path=${encodeURIComponent(entry.path)}`
      );
      if (!res.ok) throw new Error("Failed to fetch file");
      const data = await res.json();

      if (data.content && data.encoding === "base64") {
        const decoded = atob(data.content.replace(/\n/g, ""));
        setFileContent(decoded);
      } else if (data.content) {
        setFileContent(data.content);
      } else {
        setFileContent("Unable to display file content");
      }
    } catch {
      setFileContent("Failed to load file content");
    } finally {
      setFileLoading(false);
    }
  }

  const breadcrumbs = currentPath
    ? currentPath.split("/").map((segment, i, arr) => ({
        name: segment,
        path: arr.slice(0, i + 1).join("/"),
      }))
    : [];

  if (viewingFile && fileContent !== null) {
    const fileName = viewingFile.split("/").pop() || viewingFile;
    return (
      <div className="flex flex-col h-full">
        {/* File header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[#ff2d95]/10 bg-[#0a0a14]/50">
          <button
            onClick={() => {
              setViewingFile(null);
              setFileContent(null);
            }}
            className="flex items-center gap-1 text-xs text-[#00f0ff] hover:text-[#00f0ff]/80 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <span className="text-[#8888aa] text-xs">/</span>
          <span className="text-xs text-[#e0e0ff] font-mono">{viewingFile}</span>
        </div>
        {/* File content */}
        <div className="flex-1 overflow-auto p-4">
          {fileLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
            </div>
          ) : (
            <pre className="text-xs font-mono text-[#e0e0ff]/90 leading-relaxed whitespace-pre-wrap break-all bg-[#0a0a14] rounded-lg p-4 border border-[#ff2d95]/10 overflow-x-auto">
              <code>{fileContent}</code>
            </pre>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Breadcrumb navigation */}
      <div className="flex items-center gap-1 px-4 py-3 border-b border-[#ff2d95]/10 bg-[#0a0a14]/50 flex-wrap">
        <button
          onClick={() => setCurrentPath("")}
          className="text-xs text-[#00f0ff] hover:text-[#00f0ff]/80 transition-colors font-medium"
        >
          {owner}/{repoName}
        </button>
        {breadcrumbs.map((crumb) => (
          <span key={crumb.path} className="flex items-center gap-1">
            <ChevronRight className="w-3 h-3 text-[#8888aa]" />
            <button
              onClick={() => setCurrentPath(crumb.path)}
              className="text-xs text-[#00f0ff] hover:text-[#00f0ff]/80 transition-colors"
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </div>

      {/* Back button for subdirectories */}
      {currentPath && (
        <button
          onClick={() => {
            const parts = currentPath.split("/");
            parts.pop();
            setCurrentPath(parts.join("/"));
          }}
          className="flex items-center gap-2 px-4 py-2.5 text-xs text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#b44dff]/5 transition-all border-b border-[#ff2d95]/5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          ..
        </button>
      )}

      {/* File list */}
      <div className="flex-1 overflow-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
            <span className="ml-2 text-sm text-[#8888aa]">Loading...</span>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center py-12">
            <p className="text-sm text-[#ff2d95]">{error}</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <p className="text-sm text-[#8888aa]">Empty directory</p>
          </div>
        ) : (
          <div className="divide-y divide-[#ff2d95]/5">
            {entries.map((entry) => (
              <button
                key={entry.sha}
                onClick={() => handleFileClick(entry)}
                className="flex items-center gap-3 w-full px-4 py-2.5 text-left hover:bg-[#b44dff]/5 transition-all group"
              >
                {entry.type === "dir" ? (
                  <Folder className="w-4 h-4 text-[#00f0ff] shrink-0" />
                ) : (
                  getFileIcon(entry.name)
                )}
                <span className="text-sm text-[#e0e0ff] group-hover:text-[#00f0ff] transition-colors truncate flex-1">
                  {entry.name}
                </span>
                {entry.type === "file" && entry.size !== undefined && (
                  <span className="text-xs text-[#8888aa] shrink-0">
                    {formatFileSize(entry.size)}
                  </span>
                )}
                {entry.type === "dir" && (
                  <ChevronRight className="w-3.5 h-3.5 text-[#8888aa] shrink-0" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
