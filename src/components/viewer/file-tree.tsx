"use client";

import Link from "next/link";
import { Folder, File, FileText, FileCode, Image, FileJson } from "lucide-react";

interface TreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  size?: number;
}

interface FileTreeProps {
  entries: TreeEntry[];
  owner: string;
  repo: string;
  branch: string;
  currentPath?: string;
}

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const iconClass = "w-4 h-4 flex-shrink-0";

  if (["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"].includes(ext)) {
    return <Image className={`${iconClass} text-neon-green`} />;
  }
  if (["ts", "tsx", "js", "jsx", "py", "rs", "go", "java", "rb", "php", "c", "cpp", "cs"].includes(ext)) {
    return <FileCode className={`${iconClass} text-neon-cyan`} />;
  }
  if (["json", "yaml", "yml", "toml"].includes(ext)) {
    return <FileJson className={`${iconClass} text-neon-orange`} />;
  }
  if (["md", "mdx", "txt", "rst"].includes(ext)) {
    return <FileText className={`${iconClass} text-neon-purple`} />;
  }
  return <File className={`${iconClass} text-foreground-muted`} />;
}

function formatSize(bytes?: number): string {
  if (bytes === undefined || bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileTree({ entries, owner, repo, branch, currentPath }: FileTreeProps) {
  // Filter entries to current directory level
  const prefix = currentPath ? currentPath + "/" : "";
  const directChildren = entries
    .filter((e) => {
      if (!e.path.startsWith(prefix) && currentPath) return false;
      if (!currentPath && e.path.includes("/")) return false;
      if (currentPath) {
        const rest = e.path.slice(prefix.length);
        if (rest.includes("/")) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Directories first, then alphabetical
      if (a.type === "tree" && b.type !== "tree") return -1;
      if (a.type !== "tree" && b.type === "tree") return 1;
      return a.path.localeCompare(b.path);
    });

  const getName = (path: string) => path.split("/").pop() || path;

  return (
    <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
      {directChildren.map((entry, i) => {
        const name = getName(entry.path);
        const isDir = entry.type === "tree";
        const linkType = isDir ? "tree" : "blob";
        const href = `/${owner}/${repo}/${linkType}/${branch}/${entry.path}`;

        return (
          <Link
            key={entry.path}
            href={href}
            className={`flex items-center gap-3 px-4 py-2 hover:bg-[var(--background-secondary)] transition-colors ${
              i !== directChildren.length - 1 ? "border-b border-[var(--border-color)]" : ""
            }`}
          >
            {isDir ? (
              <Folder className="w-4 h-4 flex-shrink-0 text-neon-cyan" />
            ) : (
              getFileIcon(name)
            )}
            <span className={`flex-1 text-sm ${isDir ? "text-neon-cyan" : "text-foreground"}`}>
              {name}
            </span>
            {!isDir && entry.size !== undefined && (
              <span className="text-xs text-foreground-muted">{formatSize(entry.size)}</span>
            )}
          </Link>
        );
      })}
      {directChildren.length === 0 && (
        <div className="px-4 py-8 text-center text-foreground-muted text-sm">
          This directory is empty
        </div>
      )}
    </div>
  );
}
