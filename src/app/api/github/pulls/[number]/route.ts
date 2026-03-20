import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { data } = await octokit.rest.pulls.get({ owner, repo, pull_number });

  return NextResponse.json({
    title: data.title,
    body: data.body,
    state: data.state,
    draft: data.draft,
    merged: data.merged,
    mergeable: data.mergeable,
    mergeable_state: data.mergeable_state,
    head: { sha: data.head.sha, ref: data.head.ref },
    base: { ref: data.base.ref },
    user: data.user,
    labels: data.labels,
    assignees: data.assignees,
    requested_reviewers: data.requested_reviewers,
    created_at: data.created_at,
    updated_at: data.updated_at,
    merged_at: data.merged_at,
    additions: data.additions,
    deletions: data.deletions,
    changed_files: data.changed_files,
    html_url: data.html_url,
  });
});
