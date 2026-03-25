import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, type SessionWithToken } from "@/lib/auth";

// GET /api/user-vault — list followed users for current user
export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const users = await prisma.followedUser.findMany({
      where: { userId: session.user.id },
      orderBy: { followedAt: "desc" },
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("GET /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/user-vault — follow a user
export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { login } = await request.json();
    if (!login || typeof login !== "string") {
      return NextResponse.json(
        { error: "login is required" },
        { status: 400 }
      );
    }

    const followed = await prisma.followedUser.upsert({
      where: {
        userId_login: {
          userId: session.user.id,
          login,
        },
      },
      update: {},
      create: {
        userId: session.user.id,
        login,
      },
    });

    return NextResponse.json(followed, { status: 201 });
  } catch (error) {
    console.error("POST /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/user-vault — unfollow a user
export async function DELETE(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const login = request.nextUrl.searchParams.get("login");
    if (!login) {
      return NextResponse.json(
        { error: "login query parameter is required" },
        { status: 400 }
      );
    }

    await prisma.followedUser.deleteMany({
      where: {
        userId: session.user.id,
        login,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
