import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const artifactIdIdx = segments.indexOf("artifacts") + 1;
  const artifactId = segments[artifactIdIdx];
  if (!owner || !repo || !artifactId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  // GitHub answers with a redirect to a signed address. The browser downloads from there.
  const { headers } = await octokit.rest.actions.downloadArtifact({
    owner, repo, artifact_id: parseInt(artifactId), archive_format: "zip",
    request: { redirect: "manual" },
  });
  if (!headers.location) {
    return NextResponse.json({ error: "GitHub returned no download address" }, { status: 502 });
  }

  return NextResponse.json({ downloadUrl: headers.location });
});
