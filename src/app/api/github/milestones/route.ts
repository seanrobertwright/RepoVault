import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async ({ octokit, req }) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.issues.listMilestones({
    owner,
    repo,
    state: "open",
    per_page: 100,
  });

  return NextResponse.json(data);
});
