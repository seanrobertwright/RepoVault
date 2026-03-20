import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const ref = req.nextUrl.searchParams.get("ref");
  if (!owner || !repo || !ref) {
    return NextResponse.json(
      { error: "owner, repo, and ref parameters required" },
      { status: 400 }
    );
  }

  const [checksResult, statusResult] = await Promise.all([
    octokit.rest.checks.listForRef({ owner, repo, ref }),
    octokit.rest.repos.getCombinedStatusForRef({ owner, repo, ref }),
  ]);

  return NextResponse.json({
    checkRuns: checksResult.data.check_runs,
    combinedStatus: {
      state: statusResult.data.state,
      statuses: statusResult.data.statuses,
    },
  });
});
