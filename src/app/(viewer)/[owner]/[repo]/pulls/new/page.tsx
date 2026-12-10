import { notFound } from "next/navigation";
import { NewPullRequestPage } from "@/components/pulls/new-pull-request-page";
import { loadNewPullRequestPage } from "@/lib/pages/new-pull-request";
import { FailedToLoad, requireGitHubClient, type RepoParams } from "../../viewer-page";

export default async function NewPullRequest({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  const octokit = await requireGitHubClient();

  const page = await loadNewPullRequestPage(octokit, { owner, repo }).catch(() => "failed" as const);
  if (page === "failed") return <FailedToLoad what="branches" repo={`${owner}/${repo}`} />;
  if (!page) notFound();

  return <NewPullRequestPage owner={owner} repo={repo} {...page} />;
}
