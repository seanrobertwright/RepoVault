import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { owner, repo, title, body, labels, milestone } = await request.json();
    if (!owner || !repo || !title) {
      return NextResponse.json(
        { error: "owner, repo, and title are required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/issues`;
    const payload: Record<string, unknown> = { title };
    if (body) payload.body = body;
    if (labels && labels.length > 0) payload.labels = labels;
    if (milestone) payload.milestone = milestone;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return NextResponse.json(
        { error: data.message || `Error ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json({ item: data });
  } catch (error) {
    console.error("POST /api/github/issues/create error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
