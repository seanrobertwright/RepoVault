import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const owner = request.nextUrl.searchParams.get("owner");
  const repo = request.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const segments = url.pathname.split("/");
  const commentIdx = segments.indexOf("comments") + 1;
  const commentId = parseInt(segments[commentIdx], 10);

  const { resolved } = await request.json();

  // Note: GitHub's thread resolution requires GraphQL API with thread node IDs
  // This is a stub that returns the requested state
  return NextResponse.json({ resolved, commentId });
}
