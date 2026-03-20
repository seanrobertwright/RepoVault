import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async ({ octokit, req }) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const { title, body, labels, assignees, milestone } = await req.json();

  const { data } = await octokit.rest.issues.create({
    owner,
    repo,
    title,
    body,
    labels,
    assignees,
    milestone,
  });

  return NextResponse.json(data);
});
