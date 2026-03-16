import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// POST /api/dismissed -- dismiss a repo
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoFullName } = await request.json();
  if (!repoFullName) {
    return NextResponse.json(
      { error: "repoFullName required" },
      { status: 400 }
    );
  }

  const result = await prisma.dismissedRepo.upsert({
    where: {
      userId_repoFullName: {
        userId: session.user.id,
        repoFullName,
      },
    },
    update: {},
    create: {
      userId: session.user.id,
      repoFullName,
    },
  });

  return NextResponse.json({ id: result.id });
}

// DELETE /api/dismissed -- undismiss (restore) a repo
export async function DELETE(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoFullName } = await request.json();
  if (!repoFullName) {
    return NextResponse.json(
      { error: "repoFullName required" },
      { status: 400 }
    );
  }

  await prisma.dismissedRepo.deleteMany({
    where: {
      userId: session.user.id,
      repoFullName,
    },
  });

  return NextResponse.json({ success: true });
}

// GET /api/dismissed -- list all dismissed repos (for reset UI)
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dismissed = await prisma.dismissedRepo.findMany({
    where: { userId: session.user.id },
    select: { repoFullName: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ dismissed });
}
