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

  const { body, in_reply_to } = await req.json();
  if (!body || !in_reply_to) {
    return NextResponse.json(
      { error: "body and in_reply_to are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReplyForReviewComment({
    owner,
    repo,
    pull_number,
    comment_id: in_reply_to,
    body,
  });

  return NextResponse.json({
    id: data.id,
    body: data.body,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
    created_at: data.created_at,
    in_reply_to_id: data.in_reply_to_id,
  });
});
