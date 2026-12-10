import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchVisibleRepo, PUBLIC_REPO } from "@/lib/saved-repos";

/** Adds the repo to the collection, unless none was given or it isn't the user's. */
async function addToCollection(repoId: string, collectionId: string | undefined, userId: string) {
  if (!collectionId) return;
  const collection = await prisma.collection.findUnique({
    where: { id: collectionId, userId },
    select: { id: true },
  });
  if (!collection) return;
  await prisma.repoCollection.upsert({
    where: { repoId_collectionId: { repoId, collectionId } },
    update: {},
    create: { repoId, collectionId },
  });
}

// POST /api/chat/save-repo — save a repo from AI Scout suggestions to RepoVault
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const userId = session.user.id;
    const githubId = Number(body.githubId);
    const { fullName, name, owner, description, url, language, stargazersCount, forksCount, collectionId } = body;

    if (!Number.isSafeInteger(githubId) || githubId <= 0 || !fullName || !name || !owner || !url) {
      return NextResponse.json(
        { error: "Missing required repo fields" },
        { status: 400 }
      );
    }

    const saved = await prisma.repo.findUnique({
      where: { githubId },
      select: { ...PUBLIC_REPO, userId: true },
    });

    // Another user saved it first, and each GitHub repo has one entry. Theirs stays
    // as it is, and the caller gets only its public details. The repo may be private,
    // so GitHub must show it to the caller first.
    if (saved && saved.userId !== userId) {
      const visible = await fetchVisibleRepo(
        `https://api.github.com/repositories/${githubId}`,
        await getGitHubAccessToken(userId),
      );
      if (!visible) {
        return NextResponse.json({ error: "Repo not found" }, { status: 404 });
      }
      await addToCollection(saved.id, collectionId, userId);
      const { userId: _owner, ...repo } = saved;
      return NextResponse.json({ success: true, repo }, { status: 201 });
    }

    const repo = await prisma.repo.upsert({
      where: { githubId, userId },
      update: {
        description,
        stargazersCount: stargazersCount || 0,
        forksCount: forksCount || 0,
        language,
      },
      create: {
        githubId,
        fullName,
        name,
        owner,
        description: description || null,
        url,
        language: language || null,
        stargazersCount: stargazersCount || 0,
        forksCount: forksCount || 0,
        source: "manual",
        userId,
      },
    });

    await addToCollection(repo.id, collectionId, userId);

    return NextResponse.json({ success: true, repo }, { status: 201 });
  } catch (error) {
    console.error("POST /api/chat/save-repo error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
