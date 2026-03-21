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

  const { event, body, comments } = await req.json();

  if (!["APPROVE", "REQUEST_CHANGES", "COMMENT"].includes(event)) {
    return NextResponse.json(
      { error: "event must be APPROVE, REQUEST_CHANGES, or COMMENT" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number,
    event,
    body: body || "",
    comments: comments || [],
  });

  return NextResponse.json({
    id: data.id,
    state: data.state,
    body: data.body,
    submitted_at: data.submitted_at,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
  });
});
