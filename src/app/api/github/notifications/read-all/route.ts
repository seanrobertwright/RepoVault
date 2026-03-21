import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit) => {
  const body = await req.json().catch(() => ({}));
  const repo = body.repo as string | undefined;

  if (repo) {
    const [owner, repoName] = repo.split("/");
    await octokit.rest.activity.markRepoNotificationsAsRead({
      owner,
      repo: repoName,
    });
  } else {
    await octokit.rest.activity.markNotificationsAsRead();
  }

  return NextResponse.json({ success: true });
});
