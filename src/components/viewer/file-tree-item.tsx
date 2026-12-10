"use client";
import Link from "next/link";
import { Folder, File, FileCode, FileText, Image as ImageIcon, FileJson } from "lucide-react";

interface FileTreeItemProps {
  name: string; path: string; type: "blob" | "tree";
  owner: string; repo: string; branch: string; depth: number;
}

function getFileIcon(name: string, type: "blob" | "tree") {
  if (type === "tree") return <Folder size={16} className="text-primary" />;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const codeExts = ["ts", "tsx", "js", "jsx", "py", "rs", "go", "java", "c", "cpp", "rb", "php"];
  const docExts = ["md", "txt", "rst", "adoc"];
  const imgExts = ["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"];
  const jsonExts = ["json", "yaml", "yml", "toml"];
  if (codeExts.includes(ext)) return <FileCode size={16} className="text-ring" />;
  if (docExts.includes(ext)) return <FileText size={16} className="text-chart-5" />;
  if (imgExts.includes(ext)) return <ImageIcon size={16} className="text-destructive" />;
  if (jsonExts.includes(ext)) return <FileJson size={16} className="text-destructive" />;
  return <File size={16} className="text-muted-foreground" />;
}

export function FileTreeItem({ name, path, type, owner, repo, branch, depth }: FileTreeItemProps) {
  const linkType = type === "tree" ? "tree" : "blob";
  const href = `/${owner}/${repo}/${linkType}/${branch}/${path}`;
  return (
    <Link href={href} className="flex items-center gap-2 px-3 py-1.5 hover:bg-card transition-colors text-sm"
      style={{ paddingLeft: `${12 + depth * 16}px` }}>
      {getFileIcon(name, type)}
      <span className="text-foreground truncate">{name}</span>
    </Link>
  );
}
