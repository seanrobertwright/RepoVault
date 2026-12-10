import { NextResponse } from "next/server";
import type { RepoBranchesPageData } from "@/components/viewer/repo-branches";
import type { RepoCommitsPageData } from "@/components/viewer/repo-commits";
import type { RepoFilePageData } from "@/components/viewer/repo-file";
import type { RepoOverviewPageData } from "@/components/viewer/repo-overview";
import { isImageFile } from "@/lib/file-utils";
import type { Octokit } from "@/lib/github-client";
import { withGitHubSession } from "@/lib/with-github-session";

// What the pages of one GitHub repo show. Each loader returns null when GitHub does
// not have the repo, branch or file, or does not let the user see it.

type RepoAddress = { owner: string; repo: string };

const isMissing = (error: unknown) => (error as { status?: number }).status === 404;

/** What GitHub answers, or null when it answers 404. Any other failure is thrown. */
async function unlessMissing<T>(answer: Promise<{ data: T }>): Promise<T | null> {
  try {
    return (await answer).data;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** A name GitHub allows for an owner or a repo. "." and ".." would change the URL's path. */
const isRepoName = (name: string) => /^[\w.-]+$/.test(name) && !/^\.\.?$/.test(name);

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/**
 * Handles `GET /api/pages/viewer/<page>?owner=...&repo=...` with what `load` returns.
 * `required` names the other query parameters that the page cannot do without.
 */
export function viewerPageRoute(
  load: (octokit: Octokit, address: RepoAddress, params: URLSearchParams) => Promise<object | null>,
  required: string[] = [],
) {
  return withGitHubSession(async (request, octokit) => {
    const params = request.nextUrl.searchParams;
    const missing = ["owner", "repo", ...required].filter((name) => !params.get(name));
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing ${missing.join(", ")}` }, { status: 400 });
    }
    const address = { owner: params.get("owner")!, repo: params.get("repo")! };
    if (!isRepoName(address.owner) || !isRepoName(address.repo)) return notFound();

    const page = await load(octokit, address, params);
    return page ? NextResponse.json(page) : notFound();
  });
}

export async function loadRepoOverview(
  octokit: Octokit,
  address: RepoAddress,
): Promise<RepoOverviewPageData | null> {
  const [repo, readme] = await Promise.all([
    unlessMissing(octokit.rest.repos.get(address)),
    // The page is still useful when only the README cannot be loaded.
    octokit.rest.repos.getReadme(address).then(
      ({ data }) => Buffer.from(data.content, "base64").toString("utf-8"),
      () => null,
    ),
  ]);
  if (!repo) return null;

  return {
    repo: {
      description: repo.description,
      stargazersCount: repo.stargazers_count,
      forksCount: repo.forks_count,
      watchersCount: repo.subscribers_count,
      license: repo.license?.name ?? null,
      pushedAt: repo.pushed_at,
      topics: repo.topics ?? [],
      homepage: repo.homepage || null,
      url: repo.html_url,
    },
    readme: readme || null,
  };
}

export async function loadRepoFile(
  octokit: Octokit,
  address: RepoAddress,
  branch: string,
  path: string,
): Promise<RepoFilePageData | null> {
  // Git has no such names, and in a URL they would lead out of the repo.
  if (path.split("/").some((name) => name === "." || name === "..")) return null;

  const file = await unlessMissing(octokit.rest.repos.getContent({ ...address, path, ref: branch }));
  if (!file) return null;
  if (Array.isArray(file)) return { type: "directory" };

  // Absent for a submodule, and empty for a file of more than 1 MB.
  const content = "content" in file ? file.content : "";
  return {
    type: "file",
    name: file.name,
    size: file.size,
    sha: file.sha,
    content:
      content && !isImageFile(file.name) ? Buffer.from(content, "base64").toString("utf-8") : null,
    downloadUrl: file.download_url,
    htmlUrl: file.html_url,
  };
}

/** The first 100 branches, the default one first and the others by name. */
export async function loadRepoBranches(
  octokit: Octokit,
  address: RepoAddress,
): Promise<RepoBranchesPageData | null> {
  const [branches, repo] = await Promise.all([
    unlessMissing(octokit.rest.repos.listBranches({ ...address, per_page: 100 })),
    unlessMissing(octokit.rest.repos.get(address)),
  ]);
  if (!branches || !repo) return null;

  return {
    branches: branches
      .map((branch) => ({
        name: branch.name,
        isDefault: branch.name === repo.default_branch,
        isProtected: branch.protected,
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)),
  };
}

/** The last 30 commits on the default branch. With a path, only those that changed it. */
export async function loadRepoCommits(
  octokit: Octokit,
  address: RepoAddress,
  path: string,
): Promise<RepoCommitsPageData | null> {
  const commits = await unlessMissing(
    octokit.rest.repos.listCommits({ ...address, ...(path && { path }), per_page: 30 }),
  );
  if (!commits) return null;

  return {
    commits: commits.map(({ sha, commit, author, html_url }) => ({
      sha,
      subject: commit.message.split("\n")[0],
      authorName: commit.author?.name ?? null,
      authorAvatarUrl: author?.avatar_url ?? null,
      date: commit.author?.date ?? null,
      url: html_url,
    })),
  };
}
