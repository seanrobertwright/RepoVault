import { RepoCommits } from "@/components/viewer/repo-commits";
import { loadRepoCommits } from "@/lib/pages/viewer";
import { requireGitHubClient, showPage, type RepoParams } from "../viewer-page";

export default async function CommitsPage({
  params,
  searchParams,
}: {
  params: RepoParams;
  searchParams: Promise<{ path?: string | string[] }>;
}) {
  const address = await params;
  const { path: paths } = await searchParams;
  const path = typeof paths === "string" ? paths : "";
  const octokit = await requireGitHubClient();

  return showPage(address, "commits", loadRepoCommits(octokit, address, path), (page) => (
    <RepoCommits {...page} path={path} />
  ));
}
