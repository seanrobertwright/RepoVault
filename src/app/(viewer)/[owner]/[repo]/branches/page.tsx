import { RepoBranches } from "@/components/viewer/repo-branches";
import { loadRepoBranches } from "@/lib/pages/viewer";
import { requireGitHubClient, showPage, type RepoParams } from "../viewer-page";

export default async function BranchesPage({ params }: { params: RepoParams }) {
  const address = await params;
  const octokit = await requireGitHubClient();

  return showPage(address, "branches", loadRepoBranches(octokit, address), (page) => (
    <RepoBranches {...page} />
  ));
}
