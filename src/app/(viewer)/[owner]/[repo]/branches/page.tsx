import { notFound } from "next/navigation";
import { RepoBranches } from "@/components/viewer/repo-branches";
import { loadRepoBranches } from "@/lib/pages/viewer";
import { FailedToLoad, requireGitHubClient, type RepoParams } from "../viewer-page";

export default async function BranchesPage({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  const octokit = await requireGitHubClient();

  const page = await loadRepoBranches(octokit, { owner, repo }).catch(() => "failed" as const);
  if (page === "failed") return <FailedToLoad what="branches" repo={`${owner}/${repo}`} />;
  if (!page) notFound();

  return <RepoBranches {...page} />;
}
