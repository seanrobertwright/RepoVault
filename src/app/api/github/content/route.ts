import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const owner = searchParams.get("owner");
  const repo = searchParams.get("repo");
  const path = searchParams.get("path");
  const ref = searchParams.get("ref");

  if (!owner || !repo || !path) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  try {
    const octokit = createGitHubClient(accessToken);
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path,
      ...(ref ? { ref } : {}),
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to fetch content:", error);
    return NextResponse.json({ error: "Failed to fetch content" }, { status: 500 });
  }
}
