import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// POST /api/feedback -- upsert thumbs up/down
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoFullName, feedback } = await request.json();
  if (!repoFullName || !["up", "down"].includes(feedback)) {
    return NextResponse.json(
      {
        error:
          "Invalid request. Need repoFullName and feedback ('up'|'down').",
      },
      { status: 400 }
    );
  }

  const result = await prisma.recommendationFeedback.upsert({
    where: {
      userId_repoFullName: {
        userId: session.user.id,
        repoFullName,
      },
    },
    update: { feedback },
    create: {
      userId: session.user.id,
      repoFullName,
      feedback,
    },
  });

  return NextResponse.json({ id: result.id, feedback: result.feedback });
}

// DELETE /api/feedback -- remove feedback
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

  await prisma.recommendationFeedback.deleteMany({
    where: {
      userId: session.user.id,
      repoFullName,
    },
  });

  return NextResponse.json({ success: true });
}
