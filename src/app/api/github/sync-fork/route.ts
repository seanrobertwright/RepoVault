import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

// POST /api/github/sync-fork — sync a fork with its upstream parent
export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, branch } = await req.json();

  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo are required" },
      { status: 400 }
    );
  }

  // If no branch provided, look up the repo's default branch
  let targetBranch = branch;
  if (!targetBranch) {
    const { data } = await octokit.rest.repos.get({ owner, repo });
    targetBranch = data.default_branch;
  }

  try {
    // GitHub's merge-upstream API
    const res = await octokit.request(
      "POST /repos/{owner}/{repo}/merge-upstream",
      { owner, repo, branch: targetBranch }
    );

    return NextResponse.json({
      message: res.data.message,
      mergeType: res.data.merge_type,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 409) {
      return NextResponse.json(
        { error: "Merge conflict — sync manually on GitHub" },
        { status: 409 }
      );
    }
    if (status === 422) {
      return NextResponse.json(
        { error: "Already up to date" },
        { status: 422 }
      );
    }
    throw error;
  }
});
