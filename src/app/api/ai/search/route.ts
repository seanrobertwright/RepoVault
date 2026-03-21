import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { generateEmbedding, searchByEmbedding } from "@/lib/ai/embeddings";

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { query, repoFullName, contentType } = await request.json();
  if (!query) {
    return NextResponse.json({ error: "query required" }, { status: 400 });
  }

  const queryEmbedding = await generateEmbedding(query);
  if (!queryEmbedding) {
    return NextResponse.json({ error: "Failed to generate embedding. Is AI configured?" }, { status: 400 });
  }

  const results = await searchByEmbedding({
    queryEmbedding,
    repoFullName,
    contentType,
    limit: 20,
  });

  return NextResponse.json({ results });
}
