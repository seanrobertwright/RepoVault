// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    aIUsage: {
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

import { logUsage, __test__ } from "../usage-tracker";
import { prisma } from "@/lib/prisma";

const { estimateCost } = __test__;

describe("usage-tracker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logUsage creates a record with cost estimate", async () => {
    await logUsage({
      feature: "pr-summary",
      provider: "openai-compat",
      model: "gpt-4o",
      inputTokens: 1000,
      outputTokens: 500,
    });

    expect(prisma.aIUsage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        feature: "pr-summary",
        provider: "openai-compat",
        model: "gpt-4o",
        inputTokens: 1000,
        outputTokens: 500,
        costEstimate: expect.any(Number),
      }),
    });

    const call = vi.mocked(prisma.aIUsage.create).mock.calls[0][0];
    expect(call.data.costEstimate).toBeGreaterThan(0);
  });
});

describe("estimateCost", () => {
  it("prices claude-haiku-4-5-20251001 at $1/M input, $5/M output", () => {
    expect(estimateCost("claude-haiku-4-5-20251001", 1000, 1000)).toBeCloseTo(
      0.006,
      10
    );
  });
  it("returns 0 for zero tokens", () => {
    expect(estimateCost("claude-haiku-4-5-20251001", 0, 0)).toBe(0);
  });
  it("falls back to default for unknown model", () => {
    expect(estimateCost("unknown-model-xyz", 1000, 1000)).toBeCloseTo(
      0.003,
      10
    );
  });
});
