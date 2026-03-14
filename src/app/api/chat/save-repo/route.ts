import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// POST /api/chat/save-repo — save a repo from AI Scout suggestions to RepoVault
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { githubId, fullName, name, owner, description, url, language, stargazersCount, forksCount, collectionId } = body;

    if (!githubId || !fullName || !name || !owner || !url) {
      return NextResponse.json(
        { error: "Missing required repo fields" },
        { status: 400 }
      );
    }

    // Upsert the repo
    const repo = await prisma.repo.upsert({
      where: { githubId: Number(githubId) },
      update: {
        description,
        stargazersCount: stargazersCount || 0,
        forksCount: forksCount || 0,
        language,
      },
      create: {
        githubId: Number(githubId),
        fullName,
        name,
        owner,
        description: description || null,
        url,
        language: language || null,
        stargazersCount: stargazersCount || 0,
        forksCount: forksCount || 0,
        source: "manual",
        userId: session.user.id,
      },
    });

    // If a collectionId was provided, add repo to that collection
    if (collectionId) {
      const collection = await prisma.collection.findUnique({
        where: { id: collectionId },
        select: { userId: true },
      });

      if (collection && collection.userId === session.user.id) {
        await prisma.repoCollection.upsert({
          where: {
            repoId_collectionId: { repoId: repo.id, collectionId },
          },
          update: {},
          create: { repoId: repo.id, collectionId },
        });
      }
    }

    return NextResponse.json({ success: true, repo }, { status: 201 });
  } catch (error) {
    console.error("POST /api/chat/save-repo error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
