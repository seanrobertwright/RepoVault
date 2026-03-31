import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// GET /api/repos/[id]/star — check if repo is starred
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const repo = await prisma.repo.findUnique({ where: { id }, select: { owner: true, name: true } });
    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const url = `https://api.github.com/user/starred/${repo.owner}/${repo.name}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    // 204 = starred, 404 = not starred
    return NextResponse.json({ starred: response.status === 204 });
  } catch (error) {
    console.error("GET /api/repos/[id]/star error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/repos/[id]/star — star or unstar a repo
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const repo = await prisma.repo.findUnique({ where: { id }, select: { owner: true, name: true } });
    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const body = await request.json();
    const { starred } = body; // true = star, false = unstar

    const url = `https://api.github.com/user/starred/${repo.owner}/${repo.name}`;

    const response = await fetch(url, {
      method: starred ? "PUT" : "DELETE",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Length": "0",
      },
    });

    if (!response.ok && response.status !== 204) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    return NextResponse.json({ starred });
  } catch (error) {
    console.error("POST /api/repos/[id]/star error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
