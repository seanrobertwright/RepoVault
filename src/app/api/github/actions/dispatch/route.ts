import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, workflow_id, ref, inputs } = await req.json();
  if (!owner || !repo || !workflow_id || !ref) {
    return NextResponse.json({ error: "owner, repo, workflow_id, ref required" }, { status: 400 });
  }

  await octokit.rest.actions.createWorkflowDispatch({
    owner, repo, workflow_id: parseInt(workflow_id), ref, inputs: inputs || {},
  });

  return NextResponse.json({ success: true });
});
