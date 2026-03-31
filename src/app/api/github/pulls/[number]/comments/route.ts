import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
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

  const { data } = await octokit.rest.pulls.listReviewComments({
    owner,
    repo,
    pull_number,
    per_page: 100,
  });

  return NextResponse.json(
    data.map((c) => ({
      id: c.id,
      path: c.path,
      line: c.line,
      side: c.side,
      body: c.body,
      user: c.user
        ? { login: c.user.login, avatar_url: c.user.avatar_url }
        : null,
      created_at: c.created_at,
      updated_at: c.updated_at,
      diff_hunk: c.diff_hunk,
      in_reply_to_id: c.in_reply_to_id,
    }))
  );
});
