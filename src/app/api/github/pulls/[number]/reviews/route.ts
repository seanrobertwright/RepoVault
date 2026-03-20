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

  const { data } = await octokit.rest.pulls.listReviews({
    owner,
    repo,
    pull_number,
  });

  return NextResponse.json(
    data.map((r) => ({
      id: r.id,
      user: r.user
        ? { login: r.user.login, avatar_url: r.user.avatar_url }
        : null,
      state: r.state,
      body: r.body,
      submitted_at: r.submitted_at,
      html_url: r.html_url,
    }))
  );
});
