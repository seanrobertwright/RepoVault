import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// POST /api/repos/[id]/tags — add a tag to a repo
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TODO: auth check
  try {
    const { id: repoId } = await params;
    const body = await request.json();
    const { tagId } = body;

    if (!tagId) {
      return NextResponse.json(
        { error: "tagId is required" },
        { status: 400 }
      );
    }

    // Check the repo and tag exist
    const [repo, tag] = await Promise.all([
      prisma.repo.findUnique({ where: { id: repoId } }),
      prisma.tag.findUnique({ where: { id: tagId } }),
    ]);

    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    if (!tag) {
      return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    // Create the relation (upsert-like: ignore if already exists)
    const repoTag = await prisma.repoTag.upsert({
      where: {
        repoId_tagId: { repoId, tagId },
      },
      update: {},
      create: { repoId, tagId },
      include: { tag: true },
    });

    return NextResponse.json(repoTag, { status: 201 });
  } catch (error) {
    console.error("POST /api/repos/[id]/tags error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/repos/[id]/tags — remove a tag from a repo
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TODO: auth check
  try {
    const { id: repoId } = await params;
    const { searchParams } = new URL(request.url);
    const tagId = searchParams.get("tagId");

    if (!tagId) {
      return NextResponse.json(
        { error: "tagId query param is required" },
        { status: 400 }
      );
    }

    await prisma.repoTag.delete({
      where: {
        repoId_tagId: { repoId, tagId },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/repos/[id]/tags error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
