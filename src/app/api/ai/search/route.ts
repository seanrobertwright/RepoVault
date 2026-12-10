import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { generateEmbedding, searchByEmbedding } from "@/lib/ai/embeddings";
import { startActiveObservation, propagateAttributes } from "@langfuse/tracing";

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { query, repoFullName, contentType } = await request.json();
  if (!query) {
    return NextResponse.json({ error: "query required" }, { status: 400 });
  }

  return startActiveObservation("ai-search", async (span) => {
    span.update({ input: query });

    return propagateAttributes(
      {
        userId: session.user.id,
        tags: ["search"],
        metadata: { repoFullName, contentType },
      },
      async () => {
        const queryEmbedding = await generateEmbedding(query);
        if (!queryEmbedding) {
          span.update({ output: "Failed to generate embedding" });
          return NextResponse.json(
            { error: "Failed to generate embedding. Is AI configured?" },
            { status: 400 }
          );
        }

        const results = await searchByEmbedding({
          queryEmbedding,
          repoFullName,
          contentType,
          limit: 20,
        });

        span.update({ output: { resultCount: results.length } });

        return NextResponse.json({ results });
      }
    );
  });
}
