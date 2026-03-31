import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit) => {
  const { owner, repo, path, content, message, sha, branch } = await req.json();

  if (!owner || !repo || !path || !content || !message) {
    return NextResponse.json(
      { error: "owner, repo, path, content, and message are required" },
      { status: 400 }
    );
  }

  const params: {
    owner: string;
    repo: string;
    path: string;
    message: string;
    content: string;
    sha?: string;
    branch?: string;
  } = { owner, repo, path, message, content };

  if (sha) params.sha = sha;
  if (branch) params.branch = branch;

  const { data } = await octokit.rest.repos.createOrUpdateFileContents(params);

  return NextResponse.json({
    content: {
      name: data.content?.name,
      path: data.content?.path,
      sha: data.content?.sha,
    },
    commit: {
      sha: data.commit.sha,
      message: data.commit.message,
    },
  });
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const { owner, repo, path, sha, message, branch } = await req.json();

  if (!owner || !repo || !path || !sha || !message) {
    return NextResponse.json(
      { error: "owner, repo, path, sha, and message are required" },
      { status: 400 }
    );
  }

  const params: {
    owner: string;
    repo: string;
    path: string;
    message: string;
    sha: string;
    branch?: string;
  } = { owner, repo, path, message, sha };

  if (branch) params.branch = branch;

  const { data } = await octokit.rest.repos.deleteFile(params);

  return NextResponse.json({
    commit: {
      sha: data.commit.sha,
      message: data.commit.message,
    },
  });
});
