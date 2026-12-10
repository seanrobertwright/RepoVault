import { notFound } from "next/navigation";
import { RepoCommits } from "@/components/viewer/repo-commits";
import { loadRepoCommits } from "@/lib/pages/viewer";
import { FailedToLoad, requireGitHubClient, type RepoParams } from "../viewer-page";

export default async function CommitsPage({
  params,
  searchParams,
}: {
  params: RepoParams;
  searchParams: Promise<{ path?: string | string[] }>;
}) {
  const { owner, repo } = await params;
  const { path: paths } = await searchParams;
  const path = typeof paths === "string" ? paths : "";
  const octokit = await requireGitHubClient();

  const page = await loadRepoCommits(octokit, { owner, repo }, path).catch(() => "failed" as const);
  if (page === "failed") return <FailedToLoad what="commits" repo={`${owner}/${repo}`} />;
  if (!page) notFound();

  return <RepoCommits {...page} path={path} />;
}
