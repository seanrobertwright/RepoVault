import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listSelfHostedRunnersForRepo({ owner, repo });
  return NextResponse.json(data);
});
