import { NextRequest, NextResponse } from "next/server";
import { auth, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const owner = searchParams.get("owner");
  const repo = searchParams.get("repo");
  const sha = searchParams.get("sha");

  if (!owner || !repo || !sha) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  try {
    const octokit = createGitHubClient(session.accessToken);
    const { data } = await octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: sha,
      recursive: "1",
    });

    return NextResponse.json({
      tree: data.tree,
      truncated: data.truncated,
    });
  } catch (error) {
    console.error("Failed to fetch tree:", error);
    return NextResponse.json({ error: "Failed to fetch tree" }, { status: 500 });
  }
}
