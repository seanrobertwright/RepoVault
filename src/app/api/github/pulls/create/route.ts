import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, title, body, head, base, draft } = await req.json();

  if (!owner || !repo || !title || !head || !base) {
    return NextResponse.json(
      { error: "owner, repo, title, head, and base are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.create({
    owner,
    repo,
    title,
    body: body || "",
    head,
    base,
    draft: draft || false,
  });

  return NextResponse.json({
    number: data.number,
    title: data.title,
    state: data.state,
    html_url: data.html_url,
    head: { ref: data.head.ref, sha: data.head.sha },
    base: { ref: data.base.ref },
    draft: data.draft,
    created_at: data.created_at,
  });
});
