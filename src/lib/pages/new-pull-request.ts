import type { NewPullRequestPageData } from "@/components/pulls/new-pull-request-page";
import type { Octokit } from "@/lib/github-client";
import { unlessMissing } from "@/lib/pages/viewer";
import type { RepoAddress } from "@/lib/repo-code-address";

/** What the new-pull-request page shows, or null when GitHub does not have the repo. */
export async function loadNewPullRequestPage(
  octokit: Octokit,
  address: RepoAddress,
): Promise<NewPullRequestPageData | null> {
  const repo = await unlessMissing(octokit.rest.repos.get(address));
  return repo && { defaultBranch: repo.default_branch };
}
