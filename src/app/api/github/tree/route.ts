import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const sha = req.nextUrl.searchParams.get("sha") || "HEAD";

  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  try {
    const { data } = await octokit.rest.git.getTree({
      owner, repo, tree_sha: sha, recursive: "1",
    });
    return NextResponse.json({
      sha: data.sha, tree: data.tree, truncated: data.truncated,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) return NextResponse.json({ error: "Tree not found" }, { status: 404 });
    throw error;
  }
});
