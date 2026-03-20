"use client";
import Link from "next/link";
import { Folder, File, FileCode, FileText, Image, FileJson } from "lucide-react";

interface FileTreeItemProps {
  name: string; path: string; type: "blob" | "tree";
  owner: string; repo: string; branch: string; depth: number;
}

function getFileIcon(name: string, type: "blob" | "tree") {
  if (type === "tree") return <Folder size={16} className="text-[#00f0ff]" />;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const codeExts = ["ts", "tsx", "js", "jsx", "py", "rs", "go", "java", "c", "cpp", "rb", "php"];
  const docExts = ["md", "txt", "rst", "adoc"];
  const imgExts = ["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"];
  const jsonExts = ["json", "yaml", "yml", "toml"];
  if (codeExts.includes(ext)) return <FileCode size={16} className="text-[#b44dff]" />;
  if (docExts.includes(ext)) return <FileText size={16} className="text-[#39ff14]" />;
  if (imgExts.includes(ext)) return <Image size={16} className="text-[#ff6e27]" />;
  if (jsonExts.includes(ext)) return <FileJson size={16} className="text-[#ff2d95]" />;
  return <File size={16} className="text-[#8888aa]" />;
}

export function FileTreeItem({ name, path, type, owner, repo, branch, depth }: FileTreeItemProps) {
  const linkType = type === "tree" ? "tree" : "blob";
  const href = `/${owner}/${repo}/${linkType}/${branch}/${path}`;
  return (
    <Link href={href} className="flex items-center gap-2 px-3 py-1.5 hover:bg-[#1a1a2e] transition-colors text-sm"
      style={{ paddingLeft: `${12 + depth * 16}px` }}>
      {getFileIcon(name, type)}
      <span className="text-[#e0e0ff] truncate">{name}</span>
    </Link>
  );
}
