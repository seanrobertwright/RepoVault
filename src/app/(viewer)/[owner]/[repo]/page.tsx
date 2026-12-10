import { notFound } from "next/navigation";
import { RepoOverview } from "@/components/viewer/repo-overview";
import { loadRepoOverview } from "@/lib/pages/viewer";
import { FailedToLoad, requireGitHubClient, type RepoParams } from "./viewer-page";

export default async function RepoOverviewPage({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  const octokit = await requireGitHubClient();

  const page = await loadRepoOverview(octokit, { owner, repo }).catch(() => "failed" as const);
  if (page === "failed") return <FailedToLoad what="details" repo={`${owner}/${repo}`} />;
  if (!page) notFound();

  return <RepoOverview owner={owner} name={repo} {...page} />;
}
