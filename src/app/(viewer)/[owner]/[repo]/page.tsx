import { RepoOverview } from "@/components/viewer/repo-overview";
import { loadRepoOverview } from "@/lib/pages/viewer";
import { requireGitHubClient, showPage, type RepoParams } from "./viewer-page";

export default async function RepoOverviewPage({ params }: { params: RepoParams }) {
  const address = await params;
  const octokit = await requireGitHubClient();

  return showPage(address, "details", loadRepoOverview(octokit, address), (page) => (
    <RepoOverview owner={address.owner} name={address.repo} {...page} />
  ));
}
