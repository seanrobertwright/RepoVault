"use client";

import { use } from "react";
import { useRepoTree } from "@/hooks/use-repo-tree";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileTree } from "@/components/viewer/file-tree";
import { AlertTriangle, Loader2 } from "lucide-react";

export default function TreePage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}) {
  const { owner, repo, path: pathSegments } = use(params);

  const branch = pathSegments?.[0] || "main";
  const filePath = pathSegments?.slice(1) || [];
  const currentPath = filePath.join("/");

  const { entries, loading, error, truncated } = useRepoTree(owner, repo, branch);

  if (loading) {
    return (
      <div className="space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 text-neon-cyan animate-spin" />
          <span className="ml-3 text-foreground-muted">Loading repository tree...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <AlertTriangle className="w-8 h-8 text-neon-pink mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
              Failed to load
            </h2>
            <p className="text-foreground-muted text-sm">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />

      {truncated && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--background-card)] border border-neon-orange/30 text-sm text-neon-orange">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          This tree is truncated. The repository may contain more files than shown.
        </div>
      )}

      <FileTree
        entries={entries}
        owner={owner}
        repo={repo}
        branch={branch}
        currentPath={currentPath || undefined}
      />
    </div>
  );
}
