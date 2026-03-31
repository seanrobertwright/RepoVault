import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listRepoVariables({ owner, repo });
  return NextResponse.json(data);
});

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || value === undefined) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  await octokit.rest.actions.createRepoVariable({ owner, repo, name, value });
  return NextResponse.json({ success: true });
});

export const PATCH = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || value === undefined) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  await octokit.rest.actions.updateRepoVariable({ owner, repo, name, value });
  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const name = req.nextUrl.searchParams.get("name");
  if (!owner || !repo || !name) {
    return NextResponse.json({ error: "owner, repo, name required" }, { status: 400 });
  }

  await octokit.rest.actions.deleteRepoVariable({ owner, repo, name });
  return NextResponse.json({ success: true });
});
