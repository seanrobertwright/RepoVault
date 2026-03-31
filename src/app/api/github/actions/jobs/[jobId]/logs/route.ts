import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const jobIdIdx = segments.indexOf("jobs") + 1;
  const jobId = segments[jobIdIdx];
  if (!owner || !repo || !jobId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const tail = parseInt(req.nextUrl.searchParams.get("tail") || "0");

  const { data } = await octokit.rest.actions.downloadJobLogsForWorkflowRun({
    owner, repo, job_id: parseInt(jobId),
  });

  // data is a redirect URL string — fetch the actual log content
  const logText = typeof data === "string" ? data : new TextDecoder().decode(data as ArrayBuffer);

  if (tail > 0) {
    const lines = logText.split("\n");
    return NextResponse.json({ content: lines.slice(-tail).join("\n"), totalLines: lines.length });
  }

  return NextResponse.json({ content: logText, totalLines: logText.split("\n").length });
});
