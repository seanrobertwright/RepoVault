"use client";
import { useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { FileTreeItem } from "./file-tree-item";

interface TreeEntry { path: string; mode: string; type: "blob" | "tree"; sha: string; size?: number; }
interface TreeNode { name: string; path: string; type: "blob" | "tree"; depth: number; }

function buildSortedTree(entries: TreeEntry[]): TreeNode[] {
  const sorted = [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === "tree" ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
  return sorted.map((entry) => ({
    name: entry.path.split("/").pop() || entry.path,
    path: entry.path, type: entry.type,
    depth: entry.path.split("/").length - 1,
  }));
}

interface FileTreeProps {
  entries: TreeEntry[]; owner: string; repo: string; branch: string; currentPath?: string;
}

export function FileTree({ entries, owner, repo, branch, currentPath }: FileTreeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodes = useMemo(() => {
    const prefix = currentPath ? `${currentPath}/` : "";
    const filtered = entries.filter((e) => {
      if (!currentPath) return !e.path.includes("/");
      const relativePath = e.path.startsWith(prefix) ? e.path.slice(prefix.length) : null;
      return relativePath && !relativePath.includes("/");
    });
    return buildSortedTree(filtered);
  }, [entries, currentPath]);

  const virtualizer = useVirtualizer({
    count: nodes.length, getScrollElement: () => containerRef.current,
    estimateSize: () => 32, overscan: 20,
  });

  return (
    <div ref={containerRef} className="overflow-auto h-full border-r border-[#2a2a3a]">
      <div style={{ height: `${virtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const node = nodes[virtualRow.index];
          return (
            <div key={node.path} style={{
              position: "absolute", top: 0, left: 0, width: "100%",
              height: `${virtualRow.size}px`, transform: `translateY(${virtualRow.start}px)`,
            }}>
              <FileTreeItem name={node.name} path={node.path} type={node.type}
                owner={owner} repo={repo} branch={branch} depth={0} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
