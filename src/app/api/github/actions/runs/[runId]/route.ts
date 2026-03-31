import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const runId = req.nextUrl.pathname.split("/").at(-1);
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.getWorkflowRun({
    owner, repo, run_id: parseInt(runId),
  });
  return NextResponse.json(data);
});

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const runId = req.nextUrl.pathname.split("/").at(-1);
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action || "rerun";

  if (action === "cancel") {
    await octokit.rest.actions.cancelWorkflowRun({
      owner, repo, run_id: parseInt(runId),
    });
  } else if (action === "rerun-failed") {
    await octokit.rest.actions.reRunWorkflowFailedJobs({
      owner, repo, run_id: parseInt(runId),
    });
  } else {
    await octokit.rest.actions.reRunWorkflow({
      owner, repo, run_id: parseInt(runId),
    });
  }

  return NextResponse.json({ success: true });
});
