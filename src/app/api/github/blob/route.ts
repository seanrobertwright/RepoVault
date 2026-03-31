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
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref });
    if (Array.isArray(data)) return NextResponse.json({ type: "dir", entries: data });
    if (data.type !== "file") return NextResponse.json({ type: data.type, data });

    let content: string | null = null;
    if ("content" in data && data.content && data.encoding === "base64") {
      content = Buffer.from(data.content, "base64").toString("utf-8");
    }

    return NextResponse.json({
      type: "file", name: data.name, path: data.path, size: data.size,
      sha: data.sha, content, encoding: data.encoding,
      downloadUrl: data.download_url, htmlUrl: data.html_url,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) return NextResponse.json({ error: "File not found" }, { status: 404 });
    throw error;
  }
});
