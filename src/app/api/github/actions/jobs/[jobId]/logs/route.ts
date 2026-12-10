import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

const DOWNLOAD_TIMEOUT_MS = 60_000;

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

  // GitHub answers with a redirect to a signed address on another site, which must
  // not get the user's token.
  const { headers } = await octokit.rest.actions.downloadJobLogsForWorkflowRun({
    owner, repo, job_id: parseInt(jobId),
    request: { redirect: "manual" },
  });
  const log = headers.location
    ? await fetch(headers.location, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
    : null;
  if (!log?.ok) {
    return NextResponse.json({ error: "Couldn't download the job log" }, { status: 502 });
  }
  const logText = await log.text();

  if (tail > 0) {
    const lines = logText.split("\n");
    return NextResponse.json({ content: lines.slice(-tail).join("\n"), totalLines: lines.length });
  }

  return NextResponse.json({ content: logText, totalLines: logText.split("\n").length });
});
