import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const fullName = req.nextUrl.searchParams.get("fullName");
  if (!fullName || typeof fullName !== "string") {
    return NextResponse.json(
      { error: "fullName parameter required" },
      { status: 400 }
    );
  }

  const [owner, name] = fullName.split("/");
  if (!owner || !name) {
    return NextResponse.json(
      { error: "fullName must be in owner/repo format" },
      { status: 400 }
    );
  }

  try {
    const { data } = await octokit.rest.repos.get({ owner, repo: name });

    // If it's a fork, fetch how far behind upstream it is
    let parentFullName: string | null = null;
    let defaultBranch: string | null = null;
    let behindBy: number | null = null;

    if (data.fork && data.parent) {
      parentFullName = data.parent.full_name;
      defaultBranch = data.default_branch || "main";
      const parentDefaultBranch = data.parent.default_branch || "main";
      const forkOwner = data.full_name.split("/")[0];

      try {
        const compareRes = await octokit.rest.repos.compareCommits({
          owner: data.parent.owner.login,
          repo: data.parent.name,
          base: parentDefaultBranch,
          head: `${forkOwner}:${defaultBranch}`,
        });
        behindBy = compareRes.data.behind_by ?? 0;
      } catch {
        // Compare may fail for private/deleted parents
      }
    }

    const repo = {
      id: `github:${data.full_name}`,
      name: data.name,
      owner: data.owner.login,
      fullName: data.full_name,
      description: data.description || null,
      language: data.language || null,
      stargazersCount: data.stargazers_count,
      forksCount: data.forks_count,
      openIssuesCount: data.open_issues_count,
      isArchived: data.archived,
      isFork: data.fork,
      parentFullName,
      defaultBranch,
      behindBy,
      source: "github",
      url: data.html_url,
      homepage: data.homepage || null,
      lastActivityAt: data.pushed_at || null,
      latestRelease: null,
      latestReleaseAt: null,
      createdAt: data.created_at,
    };

    return NextResponse.json(repo);
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }
    if (status === 403) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }
    throw error;
  }
});
