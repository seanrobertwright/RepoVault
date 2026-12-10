import { notFound, redirect } from "next/navigation";
import { RepoFile } from "@/components/viewer/repo-file";
import { loadRepoFile } from "@/lib/pages/viewer";
import { codeHref, parseCodeAddress } from "@/lib/repo-code-address";
import { getLanguageFromPath, highlightCode } from "@/lib/shiki";
import { FailedToLoad, requireGitHubClient } from "../../viewer-page";

export default async function BlobPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}) {
  const { owner, repo, path: segments = [] } = await params;
  const octokit = await requireGitHubClient();
  const address = parseCodeAddress(segments);
  if (!address) notFound();
  const { path } = address;
  const branch = address.branch || "main";

  const file = await loadRepoFile(octokit, { owner, repo }, branch, path).catch(() => "failed" as const);
  if (file === "failed") return <FailedToLoad what="the file" repo={`${owner}/${repo}`} />;
  if (!file) notFound();
  if (file.type === "directory") redirect(codeHref("tree", { owner, repo, branch, path }));

  return (
    <RepoFile
      owner={owner}
      repo={repo}
      branch={branch}
      path={path}
      file={file}
      highlightedHtml={
        file.content === null ? "" : await highlightCode(file.content, getLanguageFromPath(path))
      }
    />
  );
}
