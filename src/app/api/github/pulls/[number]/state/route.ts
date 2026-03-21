import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PATCH = withGitHubSession(async (req, octokit) => {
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

  const { state } = await req.json();
  if (state !== "open" && state !== "closed") {
    return NextResponse.json(
      { error: "state must be 'open' or 'closed'" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.update({
    owner,
    repo,
    pull_number,
    state,
  });

  return NextResponse.json({
    number: data.number,
    state: data.state,
    merged: data.merged,
    updated_at: data.updated_at,
  });
});
