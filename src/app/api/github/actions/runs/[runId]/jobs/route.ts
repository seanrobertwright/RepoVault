import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const runIdIdx = segments.indexOf("runs") + 1;
  const runId = segments[runIdIdx];
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const jobs = await octokit.paginate(octokit.rest.actions.listJobsForWorkflowRun, {
    owner, repo, run_id: parseInt(runId), per_page: 100,
  });
  return NextResponse.json({ total_count: jobs.length, jobs });
});
