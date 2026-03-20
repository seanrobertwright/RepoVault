import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function PATCH(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { owner, repo, number, ...updates } = await request.json();
    if (!owner || !repo || !number) {
      return NextResponse.json(
        { error: "owner, repo, and number are required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/issues/${number}`;
    const response = await fetch(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(updates),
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
    console.error("PATCH /api/github/issues/update error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
