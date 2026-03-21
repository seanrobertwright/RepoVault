import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { body, path, line, side, commit_id } = await req.json();
  if (!body || !path || !commit_id) {
    return NextResponse.json(
      { error: "body, path, and commit_id are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReviewComment({
    owner,
    repo,
    pull_number,
    body,
    path,
    line: line || undefined,
    side: side || "RIGHT",
    commit_id,
  });

  return NextResponse.json({
    id: data.id,
    body: data.body,
    path: data.path,
    line: data.line,
    side: data.side,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
    created_at: data.created_at,
    diff_hunk: data.diff_hunk,
  });
});
