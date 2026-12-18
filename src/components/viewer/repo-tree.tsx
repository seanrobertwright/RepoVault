"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import type { RepoTreeData } from "@/hooks/use-repo-tree";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileTree } from "@/components/viewer/file-tree";
import { ReadmeCard } from "@/components/viewer/readme-card";
import type { CodeAddress } from "@/lib/repo-code-address";
import type { GitHubJson } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

function useReadme(owner: string, repo: string) {
  return useQuery({
    queryKey: ["readme", owner, repo],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/content?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=README.md`,
        { credentials: "include" }
      );
      if (!res.ok) return null;
      const answer: GitHubJson = await res.json();
      const data = fromGitHub<{ content?: string; encoding?: string }>(answer);
      if (data.content && data.encoding === "base64") {
        return atob(data.content.replace(/\n/g, ""));
      }
      return null;
    },
    staleTime: 5 * 60 * 1000,
  });
}

/** `path` is the folder to show. Empty for the top one. */
type RepoTreeProps = Required<CodeAddress> & Pick<RepoTreeData, "tree" | "truncated">;

/** The files and folders in one folder of a repo. */
export function RepoTree({ owner, repo, branch, path, tree, truncated }: RepoTreeProps) {
  const { data: readmeContent } = useReadme(owner, repo);

  // Only show README at root level (no subdirectory selected)
  const showReadme = path === "" && readmeContent;

  return (
    <div className="p-6 space-y-4">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={path} />

      {truncated && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary border border-destructive/30 text-sm text-destructive">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          This tree is truncated. The repository may contain more files than shown.
        </div>
      )}

      <div className="border border-border rounded-lg bg-secondary overflow-auto max-h-[calc(100vh-250px)]">
        <FileTree
          entries={tree}
          owner={owner}
          repo={repo}
          branch={branch}
          currentPath={path || undefined}
        />
      </div>

      {/* README below file tree (like GitHub) */}
      {showReadme && (
        <ReadmeCard
          readme={readmeContent}
          className="overflow-x-auto break-words prose-code:break-all prose-pre:overflow-x-auto prose-img:max-w-full"
        />
      )}
    </div>
  );
}
