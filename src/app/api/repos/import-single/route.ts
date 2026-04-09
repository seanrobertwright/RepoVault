import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req: NextRequest, octokit, session) => {
  const userId = session.user.id;
  const { fullName, star } = await req.json();

  if (!fullName || typeof fullName !== "string") {
    return NextResponse.json({ error: "fullName is required" }, { status: 400 });
  }

  const parts = fullName.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return NextResponse.json({ error: "Invalid fullName format (expected owner/name)" }, { status: 400 });
  }

  const [owner, name] = parts;

  // Check if repo already exists for this user
  const existing = await prisma.repo.findFirst({
    where: { fullName, userId },
  });

  if (existing) {
    return NextResponse.json({
      id: existing.id,
      fullName: existing.fullName,
      name: existing.name,
      owner: existing.owner,
    });
  }

  // Fetch repo details from GitHub
  const { data: ghRepo } = await octokit.rest.repos.get({ owner, repo: name });

  // Star the repo if requested (non-fatal)
  if (star) {
    try {
      await octokit.rest.activity.starRepoForAuthenticatedUser({ owner, repo: name });
    } catch {
      // Starring is best-effort
    }
  }

  // Create Repo record
  const repo = await prisma.repo.create({
    data: {
      githubId: ghRepo.id,
      fullName: ghRepo.full_name,
      name: ghRepo.name,
      owner: ghRepo.owner.login,
      description: ghRepo.description ?? null,
      url: ghRepo.html_url,
      homepage: ghRepo.homepage ?? null,
      language: ghRepo.language ?? null,
      stargazersCount: ghRepo.stargazers_count,
      forksCount: ghRepo.forks_count,
      openIssuesCount: ghRepo.open_issues_count,
      isArchived: ghRepo.archived,
      isFork: ghRepo.fork,
      source: "star",
      lastActivityAt: ghRepo.pushed_at ? new Date(ghRepo.pushed_at) : null,
      topics: ghRepo.topics?.join(",") ?? null,
      userId,
    },
  });

  return NextResponse.json(
    {
      id: repo.id,
      fullName: repo.fullName,
      name: repo.name,
      owner: repo.owner,
    },
    { status: 201 }
  );
});
