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
          <Loader2 className="w-6 h-6 text-[#00f0ff] animate-spin" />
          <span className="ml-3 text-[#8888aa]">Loading repository tree...</span>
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
            <AlertTriangle className="w-8 h-8 text-[#ff2d95] mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-[#ff2d95] mb-1">Failed to load</h2>
            <p className="text-[#8888aa] text-sm">{error?.message || "Unknown error"}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="tree" />

      {data.truncated && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#12121f] border border-[#ff6e27]/30 text-sm text-[#ff6e27]">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          This tree is truncated. The repository may contain more files than shown.
        </div>
      )}

      <div className="border border-[#2a2a3a] rounded-lg bg-[#12121f] overflow-auto max-h-[calc(100vh-250px)]">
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
        <div className="border border-[#2a2a3a] rounded-xl bg-[#12121f] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a3a] bg-[#16162a]">
            <h2 className="text-sm font-semibold text-[#e0e0ff]">README.md</h2>
          </div>
          <div className="p-6 prose prose-invert prose-sm max-w-none overflow-x-auto break-words
            prose-headings:text-[#e0e0ff] prose-headings:border-b prose-headings:border-[#2a2a3a] prose-headings:pb-2
            prose-p:text-[#c0c0d0] prose-a:text-[#00f0ff] prose-strong:text-[#e0e0ff]
            prose-code:text-[#ff2d95] prose-code:bg-[#1a1a3a] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:break-all
            prose-pre:bg-[#0a0a14] prose-pre:border prose-pre:border-[#2a2a3a] prose-pre:overflow-x-auto
            prose-li:text-[#c0c0d0] prose-blockquote:border-[#2a2a3a] prose-blockquote:text-[#8888aa]
            prose-hr:border-[#2a2a3a] prose-img:rounded-lg prose-img:max-w-full">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {readmeContent}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}
