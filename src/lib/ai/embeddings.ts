import { prisma } from "@/lib/prisma";
import { getAISettings } from "./ai-settings";
import { createAIProvider } from "./provider-factory";
import { logUsage } from "./usage-tracker";

// Cosine similarity between two Float32Arrays
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function serializeEmbedding(embedding: number[]): Uint8Array<ArrayBuffer> {
  const f32 = new Float32Array(embedding);
  const ab = f32.buffer.slice(0) as ArrayBuffer;
  return new Uint8Array(ab);
}

export function deserializeEmbedding(buffer: Uint8Array): Float32Array {
  // Copy into a fresh ArrayBuffer to ensure alignment and avoid SharedArrayBuffer issues
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  return new Float32Array(ab);
}

// Generate embedding via AI provider (uses chat completion as fallback if no embedding API)
export async function generateEmbedding(text: string): Promise<number[] | null> {
  const settings = await getAISettings();
  if (!settings.isConfigured) return null;

  // Use the AI chat endpoint to generate a pseudo-embedding via summarization
  // Real embedding APIs would be better but this works across all providers
  const provider = await createAIProvider(settings);
  if (!provider) return null;

  try {
    const response = await provider.chat([
      {
        role: "system",
        content: "You are an embedding generator. Given text, output ONLY a JSON array of 64 floating point numbers between -1 and 1 that represent the semantic meaning of the text. No other output.",
      },
      { role: "user", content: text.slice(0, 2000) },
    ], { temperature: 0, maxTokens: 500 });

    await logUsage({
      feature: "embedding",
      provider: settings.provider,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    const parsed = JSON.parse(response.content);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function storeEmbedding(params: {
  repoFullName: string;
  contentType: string;
  contentId: string;
  embedding: number[];
  model: string;
}): Promise<void> {
  await prisma.embedding.upsert({
    where: {
      repoFullName_contentType_contentId: {
        repoFullName: params.repoFullName,
        contentType: params.contentType,
        contentId: params.contentId,
      },
    },
    create: {
      repoFullName: params.repoFullName,
      contentType: params.contentType,
      contentId: params.contentId,
      embedding: serializeEmbedding(params.embedding),
      model: params.model,
    },
    update: {
      embedding: serializeEmbedding(params.embedding),
      model: params.model,
    },
  });
}

export async function searchByEmbedding(params: {
  queryEmbedding: number[];
  repoFullName?: string;
  contentType?: string;
  limit?: number;
}): Promise<Array<{ contentType: string; contentId: string; repoFullName: string; similarity: number }>> {
  const where: Record<string, unknown> = {};
  if (params.repoFullName) where.repoFullName = params.repoFullName;
  if (params.contentType) where.contentType = params.contentType;

  const embeddings = await prisma.embedding.findMany({ where, take: 500 });
  const queryVec = new Float32Array(params.queryEmbedding);

  const results = embeddings
    .map((e) => ({
      contentType: e.contentType,
      contentId: e.contentId,
      repoFullName: e.repoFullName,
      similarity: cosineSimilarity(queryVec, deserializeEmbedding(e.embedding)),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, params.limit || 10);

  return results;
}
