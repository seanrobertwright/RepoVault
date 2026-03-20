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
  const issue_number = Number(segments[segments.length - 1]);

  const { data } = await octokit.rest.issues.get({
    owner,
    repo,
    issue_number,
  });

  return NextResponse.json(data);
});

export const PATCH = withGitHubSession(async ({ octokit, req }) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const segments = req.nextUrl.pathname.split("/");
  const issue_number = Number(segments[segments.length - 1]);

  const body = await req.json();
  const { data } = await octokit.rest.issues.update({
    owner,
    repo,
    issue_number,
    ...body,
  });

  return NextResponse.json(data);
});
