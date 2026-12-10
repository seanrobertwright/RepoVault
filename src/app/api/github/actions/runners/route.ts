import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  try {
    const { data } = await octokit.rest.actions.listSelfHostedRunnersForRepo({ owner, repo });
    return NextResponse.json(data);
  } catch (error) {
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? (error as { status?: number }).status
        : undefined;
    if (status === 403 || status === 404) {
      return NextResponse.json({ total_count: 0, runners: [], restricted: true });
    }
    throw error;
  }
});
