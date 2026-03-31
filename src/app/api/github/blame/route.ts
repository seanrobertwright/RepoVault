import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const path = req.nextUrl.searchParams.get("path");
  const ref = req.nextUrl.searchParams.get("ref") || undefined;

  if (!owner || !repo || !path) {
    return NextResponse.json({ error: "owner, repo, and path required" }, { status: 400 });
  }

  try {
    const { data } = await octokit.rest.repos.listCommits({
      owner, repo, path, sha: ref, per_page: 100,
    });
    const commits = data.map((c) => ({
      sha: c.sha.substring(0, 7), fullSha: c.sha,
      message: c.commit.message.split("\n")[0],
      author: c.commit.author?.name || c.author?.login || "unknown",
      authorAvatar: c.author?.avatar_url || null,
      date: c.commit.author?.date || null, htmlUrl: c.html_url,
    }));
    return NextResponse.json({ commits });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) return NextResponse.json({ error: "Not found" }, { status: 404 });
    throw error;
  }
});
