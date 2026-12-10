import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

// GET /api/tags — list all tags for the user with repo counts
export async function GET(_request: NextRequest) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tags = await prisma.tag.findMany({
      where: { userId: session.user.id },
      include: {
        _count: {
          select: { repoTags: { where: { repo: { userId: session.user.id } } } },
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
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { name, color } = body;

    if (!name) {
      return NextResponse.json(
        { error: "name is required" },
        { status: 400 }
      );
    }

    // Check for existing tag
    const existingTag = await prisma.tag.findFirst({
        where: {
            userId: session.user.id,
            name: { equals: name.trim() }
        }
    });

    if (existingTag) {
        return NextResponse.json({ error: "Tag already exists" }, { status: 400 });
    }

    const tag = await prisma.tag.create({
      data: {
        name: name.trim(),
        color: color || "#ff00ff",
        userId: session.user.id,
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
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const tagId = searchParams.get("id");

    if (!tagId) {
      return NextResponse.json(
        { error: "id query param is required" },
        { status: 400 }
      );
    }

    // Verify tag belongs to user
    const tag = await prisma.tag.findUnique({
      where: { id: tagId },
      select: { userId: true }
    });

    if (!tag) {
       return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    if (tag.userId !== session.user.id) {
       return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
