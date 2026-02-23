import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/tags — list all tags for the user with repo counts
export async function GET(_request: NextRequest) {
  // TODO: auth check — get session and extract userId
  // const session = await auth();
  // if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // const userId = session.user.id;

  try {
    const tags = await prisma.tag.findMany({
      // TODO: filter by userId once auth is integrated
      // where: { userId },
      include: {
        _count: {
          select: { repoTags: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const result = tags.map((tag) => ({
      ...tag,
      repoCount: tag._count.repoTags,
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/tags error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/tags — create a new tag
export async function POST(request: NextRequest) {
  // TODO: auth check
  try {
    const body = await request.json();
    const { name, color, userId } = body;

    if (!name || !userId) {
      return NextResponse.json(
        { error: "name and userId are required" },
        { status: 400 }
      );
    }

    const tag = await prisma.tag.create({
      data: {
        name,
        color: color || "#ff00ff",
        userId,
      },
    });

    return NextResponse.json(tag, { status: 201 });
  } catch (error) {
    console.error("POST /api/tags error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/tags — delete a tag by id
export async function DELETE(request: NextRequest) {
  // TODO: auth check
  try {
    const { searchParams } = new URL(request.url);
    const tagId = searchParams.get("id");

    if (!tagId) {
      return NextResponse.json(
        { error: "id query param is required" },
        { status: 400 }
      );
    }

    // This will cascade-delete RepoTag entries as well
    await prisma.tag.delete({
      where: { id: tagId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/tags error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
