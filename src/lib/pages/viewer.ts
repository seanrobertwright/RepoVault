import { NextResponse } from "next/server";
import type { Octokit } from "@/lib/github-client";
import { refuseMissing } from "@/lib/pages/page-route";
import type { RepoAddress } from "@/lib/repo-code-address";
import { withGitHubSession } from "@/lib/with-github-session";

// The page endpoints of one GitHub repo that Next.js still serves. A loader returns null
// when GitHub does not have the repo, or does not let the user see it. The others are in
// crates/server/src/code.rs.

const isMissing = (error: unknown) => (error as { status?: number }).status === 404;

/** What GitHub answers, or null when it answers 404. Any other failure is thrown. */
export async function unlessMissing<T>(answer: Promise<{ data: T }>): Promise<T | null> {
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
    const refusal = refuseMissing(params, ["owner", "repo", ...required]);
    if (refusal) return refusal;
    const address = { owner: params.get("owner")!, repo: params.get("repo")! };
    if (!isRepoName(address.owner) || !isRepoName(address.repo)) return notFound();

    const page = await load(octokit, address, params);
    return page ? NextResponse.json(page) : notFound();
  });
}
