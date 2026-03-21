import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const envName = decodeURIComponent(segments.at(-1) || "");
  if (!owner || !repo || !envName) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.request(
    "GET /repos/{owner}/{repo}/environments/{environment_name}",
    { owner, repo, environment_name: envName }
  );
  return NextResponse.json(data);
});

export const PUT = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const envName = decodeURIComponent(segments.at(-1) || "");
  if (!owner || !repo || !envName) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const body = await req.json();
  const { data } = await octokit.request(
    "PUT /repos/{owner}/{repo}/environments/{environment_name}",
    { owner, repo, environment_name: envName, ...body }
  );
  return NextResponse.json(data);
});
