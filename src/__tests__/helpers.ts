import { vi } from "vitest";
import type { AIProviderConfig } from "@/lib/ai/types";

export function mockAIConfig(
  overrides?: Partial<AIProviderConfig>
): AIProviderConfig {
  return {
    provider: "openai-compat",
    apiKey: "test-api-key",
    model: "gpt-4o-mini",
    endpointUrl: "",
    ...overrides,
  };
}

// Mock fetch for API route testing
export function mockFetch(response: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(response),
    text: () => Promise.resolve(JSON.stringify(response)),
  });
}

// Mock Prisma client
export function createMockPrisma() {
  return {
    aISettings: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    aIUsage: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({
        _sum: { inputTokens: 0, outputTokens: 0, costEstimate: 0 },
        _count: 0,
      }),
    },
  };
}
