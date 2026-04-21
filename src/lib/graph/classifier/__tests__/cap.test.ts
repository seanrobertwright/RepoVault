// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  getRolling24hSpendCents,
  projectBatchCostCents,
  checkCap,
} from "@/lib/graph/classifier/cap";

/**
 * Cap tests — rolling-24h spend SUM, batch cost projection, and
 * blocked/unblocked transitions.
 */

beforeEach(async () => {
  // Clean up any prior test-written AIUsage rows tagged with our marker.
  await prisma.aIUsage.deleteMany({
    where: { feature: "classifier-cap-test" },
  });
});

describe("projectBatchCostCents", () => {
  it("returns 2¢ per batch for labels-only", () => {
    expect(projectBatchCostCents(20, false)).toBe(2);
    expect(projectBatchCostCents(1, false)).toBe(2);
  });

  it("returns 4¢ per batch for explanation mode", () => {
    expect(projectBatchCostCents(20, true)).toBe(4);
  });

  it("rounds up partial batches", () => {
    // 21 → ceil(21/20)=2 batches → 4¢ labels / 8¢ explain
    expect(projectBatchCostCents(21, false)).toBe(4);
    expect(projectBatchCostCents(40, false)).toBe(4);
    expect(projectBatchCostCents(41, false)).toBe(6);
  });
});

describe("getRolling24hSpendCents", () => {
  it("sums costEstimate from rows in the last 24h as cents", async () => {
    const before = await getRolling24hSpendCents();

    await prisma.aIUsage.createMany({
      data: [
        {
          feature: "classifier-cap-test",
          provider: "anthropic",
          model: "claude-haiku-4-5-20251001",
          inputTokens: 100,
          outputTokens: 100,
          costEstimate: 0.05, // 5 cents
          createdAt: new Date(),
        },
        {
          feature: "classifier-cap-test",
          provider: "anthropic",
          model: "claude-haiku-4-5-20251001",
          inputTokens: 100,
          outputTokens: 100,
          costEstimate: 0.03, // 3 cents
          createdAt: new Date(Date.now() - 60 * 60 * 1000), // 1h ago
        },
        {
          feature: "classifier-cap-test",
          provider: "anthropic",
          model: "claude-haiku-4-5-20251001",
          inputTokens: 100,
          outputTokens: 100,
          costEstimate: 9.99, // old, excluded
          createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25h ago
        },
      ],
    });

    const after = await getRolling24hSpendCents();
    // Added 5 + 3 = 8 cents
    expect(after - before).toBe(8);
  });
});

describe("checkCap", () => {
  it("blocked=true when spend + projected >= cap", async () => {
    await prisma.aIUsage.create({
      data: {
        feature: "classifier-cap-test",
        provider: "anthropic",
        model: "claude-haiku-4-5-20251001",
        inputTokens: 1,
        outputTokens: 1,
        costEstimate: 4.99, // 499¢
        createdAt: new Date(),
      },
    });
    const res = await checkCap(500, false); // projected=2¢, total=501¢
    expect(res.blocked).toBe(true);
    expect(res.spendCents).toBeGreaterThanOrEqual(499);
  });

  it("blocked=false when budget available", async () => {
    // Start fresh — cap cleanup already happened in beforeEach.
    const res = await checkCap(50_000, false); // very high cap
    expect(res.blocked).toBe(false);
  });
});
