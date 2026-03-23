"use client";

import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useRepoTree } from "@/hooks/use-repo-tree";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileTree } from "@/components/viewer/file-tree";
import { AlertTriangle, Loader2 } from "lucide-react";

function useReadme(owner: string, repo: string) {
  return useQuery({
    queryKey: ["readme", owner, repo],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/content?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=README.md`,
        { credentials: "include" }
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (data.content && data.encoding === "base64") {
        return atob(data.content.replace(/\n/g, ""));
      }
      return null;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export default function TreePage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}) {
  const { owner, repo, path: pathSegments } = use(params);

  const branch = pathSegments?.[0] || "main";
  const filePath = pathSegments?.slice(1) || [];
  const currentPath = filePath.join("/");

  const { data, isLoading, error } = useRepoTree(owner, repo, branch);
  const { data: readmeContent } = useReadme(owner, repo);

  // Only show README at root level (no subdirectory selected)
  const showReadme = currentPath === "" && readmeContent;

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
          <span className="ml-3 text-muted-foreground">Loading repository tree...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-destructive mb-1">Failed to load</h2>
            <p className="text-muted-foreground text-sm">{error?.message || "Unknown error"}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />

      {data.truncated && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary border border-destructive//30 text-sm text-destructive">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          This tree is truncated. The repository may contain more files than shown.
        </div>
      )}

      <div className="border border-border rounded-lg bg-secondary overflow-auto max-h-[calc(100vh-250px)]">
        <FileTree
          entries={data.tree}
          owner={owner}
          repo={repo}
          branch={branch}
          currentPath={currentPath || undefined}
        />
      </div>

      {/* README below file tree (like GitHub) */}
      {showReadme && (
        <div className="border border-border rounded-xl bg-secondary overflow-hidden">
          <div className="px-4 py-3 border-b border-border bg-card">
            <h2 className="text-sm font-semibold text-foreground">README.md</h2>
          </div>
          <div className="p-6 prose prose-invert prose-sm max-w-none overflow-x-auto break-words
            prose-headings:text-foreground prose-headings:border-b prose-headings:border-border prose-headings:pb-2
            prose-p:text-muted-foreground prose-a:text-primary prose-strong:text-foreground
            prose-code:text-destructive prose-code:bg-accent prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:break-all
            prose-pre:bg-background prose-pre:border prose-pre:border-border prose-pre:overflow-x-auto
            prose-li:text-muted-foreground prose-blockquote:border-border prose-blockquote:text-muted-foreground
            prose-hr:border-border prose-img:rounded-lg prose-img:max-w-full">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {readmeContent}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}
