import { NewPullRequestPage } from "@/components/pulls/new-pull-request-page";
import { loadNewPullRequestPage } from "@/lib/pages/new-pull-request";
import { requireGitHubClient, showPage, type RepoParams } from "../../viewer-page";

export default async function NewPullRequest({ params }: { params: RepoParams }) {
  const address = await params;
  const octokit = await requireGitHubClient();

  return showPage(address, "branches", loadNewPullRequestPage(octokit, address), (page) => (
    <NewPullRequestPage {...address} {...page} />
  ));
}
