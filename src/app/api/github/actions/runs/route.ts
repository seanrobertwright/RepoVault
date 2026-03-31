import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const branch = req.nextUrl.searchParams.get("branch") || undefined;
  const event = req.nextUrl.searchParams.get("event") || undefined;
  const status = req.nextUrl.searchParams.get("status") || undefined;
  const workflowId = req.nextUrl.searchParams.get("workflow_id") || undefined;
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1");
  const perPage = parseInt(req.nextUrl.searchParams.get("per_page") || "20");

  const params: Record<string, unknown> = { owner, repo, page, per_page: perPage };
  if (branch) params.branch = branch;
  if (event) params.event = event;
  if (status) params.status = status;

  let data;
  if (workflowId) {
    const result = await octokit.rest.actions.listWorkflowRuns({
      ...params,
      workflow_id: parseInt(workflowId),
    } as Parameters<typeof octokit.rest.actions.listWorkflowRuns>[0]);
    data = result.data;
  } else {
    const result = await octokit.rest.actions.listWorkflowRunsForRepo(
      params as Parameters<typeof octokit.rest.actions.listWorkflowRunsForRepo>[0]
    );
    data = result.data;
  }

  return NextResponse.json(data);
});
