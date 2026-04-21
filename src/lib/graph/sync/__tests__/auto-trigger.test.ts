// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { prismaMocks } = vi.hoisted(() => ({
  prismaMocks: {
    userSettings: { findUnique: vi.fn() },
    repo: { findFirst: vi.fn() },
    syncState: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: prismaMocks,
  pragmasApplied: Promise.resolve(),
}));

import { shouldAutoSync } from "@/lib/graph/sync/auto-trigger";

beforeEach(() => {
  prismaMocks.userSettings.findUnique.mockReset();
  prismaMocks.repo.findFirst.mockReset();
  prismaMocks.syncState.findUnique.mockReset();
});

describe("shouldAutoSync (auto-trigger gate)", () => {
  it("returns false when graphStalenessMs === 0 (Never sentinel) even if SyncState is stale", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      graphStalenessMs: 0,
    });
    // Even if we configured a stale SyncState, the Never sentinel short-circuits:
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date(Date.now() - 10 * 60 * 60 * 1000),
    });

    const result = await shouldAutoSync("user-1", "o", "n");

    expect(result).toBe(false);
    // The Never sentinel must NOT fetch SyncState (wasteful) — but even
    // if it does, the answer is still false. We only assert the answer.
  });

  it("returns true when graphStalenessMs=300000 and SyncState is missing (never synced)", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      graphStalenessMs: 300_000,
    });
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncState.findUnique.mockResolvedValue(null);

    const result = await shouldAutoSync("user-1", "o", "n");
    expect(result).toBe(true);
  });

  it("returns true when graphStalenessMs=300000 and lastIncrementalAt is older than the window", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      graphStalenessMs: 300_000,
    });
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date(Date.now() - 10 * 60 * 1000), // 10 min ago
    });

    const result = await shouldAutoSync("user-1", "o", "n");
    expect(result).toBe(true);
  });

  it("returns false when graphStalenessMs=300000 and lastIncrementalAt is within the window", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      graphStalenessMs: 300_000,
    });
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date(Date.now() - 60 * 1000), // 1 min ago
    });

    const result = await shouldAutoSync("user-1", "o", "n");
    expect(result).toBe(false);
  });

  it("falls back to the 300_000 schema default when UserSettings row is absent (NOT Never)", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue(null);
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    // Make SyncState stale to prove the default behaves like 300_000 (auto-sync kicks).
    prismaMocks.syncState.findUnique.mockResolvedValue({
      lastIncrementalAt: new Date(Date.now() - 10 * 60 * 1000),
    });

    const result = await shouldAutoSync("user-1", "o", "n");
    expect(result).toBe(true);
  });

  it("returns false when the repo is not found for the user (defensive)", async () => {
    prismaMocks.userSettings.findUnique.mockResolvedValue({
      graphStalenessMs: 300_000,
    });
    prismaMocks.repo.findFirst.mockResolvedValue(null);

    const result = await shouldAutoSync("user-1", "unknown", "repo");
    expect(result).toBe(false);
  });
});
