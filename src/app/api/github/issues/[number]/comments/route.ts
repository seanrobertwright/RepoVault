import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async ({ octokit, req }) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const segments = req.nextUrl.pathname.split("/");
  // pathname: /api/github/issues/{number}/comments
  const issue_number = Number(segments[segments.length - 2]);

  const { data } = await octokit.rest.issues.listComments({
    owner,
    repo,
    issue_number,
    per_page: 50,
  });

  return NextResponse.json(data);
});

export const POST = withGitHubSession(async ({ octokit, req }) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const segments = req.nextUrl.pathname.split("/");
  const issue_number = Number(segments[segments.length - 2]);

  const { body: commentBody } = await req.json();
  const { data } = await octokit.rest.issues.createComment({
    owner,
    repo,
    issue_number,
    body: commentBody,
  });

  return NextResponse.json(data);
});
