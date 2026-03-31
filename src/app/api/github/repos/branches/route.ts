import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, branch, sha } = await req.json();

  if (!owner || !repo || !branch || !sha) {
    return NextResponse.json(
      { error: "owner, repo, branch, and sha are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.git.createRef({
    owner,
    repo,
    ref: `refs/heads/${branch}`,
    sha,
  });

  return NextResponse.json({
    ref: data.ref,
    sha: data.object.sha,
  });
});
