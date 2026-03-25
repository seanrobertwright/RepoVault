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

  // Extract sha from URL path: /api/github/commits/[sha]
  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const commitsIdx = segments.indexOf("commits");
  const sha = segments[commitsIdx + 1];

  if (!sha) {
    return NextResponse.json(
      { error: "sha parameter required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.repos.getCommit({
    owner,
    repo,
    ref: sha,
  });

  return NextResponse.json({
    sha: data.sha,
    message: data.commit.message,
    author: {
      name: data.commit.author?.name ?? null,
      email: data.commit.author?.email ?? null,
      date: data.commit.author?.date ?? null,
      avatar_url: data.author?.avatar_url ?? null,
      login: data.author?.login ?? null,
    },
    committer: {
      name: data.commit.committer?.name ?? null,
      date: data.commit.committer?.date ?? null,
      login: data.committer?.login ?? null,
    },
    stats: data.stats
      ? {
          additions: data.stats.additions,
          deletions: data.stats.deletions,
          total: data.stats.total,
        }
      : null,
    files: (data.files ?? []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch ?? null,
    })),
    html_url: data.html_url,
  });
});
