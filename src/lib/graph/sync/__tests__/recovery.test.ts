// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { syncJobMocks } = vi.hoisted(() => ({
  syncJobMocks: {
    updateMany: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { syncJob: syncJobMocks },
  pragmasApplied: Promise.resolve(),
}));

import { recoverOrphanedJobs } from "@/lib/graph/sync/recovery";

beforeEach(() => {
  syncJobMocks.updateMany.mockReset();
});

describe("recoverOrphanedJobs (SYNC-07)", () => {
  it("marks queued + running rows as failed with lastError='server restart'", async () => {
    syncJobMocks.updateMany.mockResolvedValue({ count: 2 });

    const count = await recoverOrphanedJobs();

    expect(count).toBe(2);
    expect(syncJobMocks.updateMany).toHaveBeenCalledTimes(1);
    const call = syncJobMocks.updateMany.mock.calls[0][0];
    // Where clause: status in queued|running
    expect(call.where).toEqual({
      status: { in: ["queued", "running"] },
    });
    // Data: flip to failed, record lastError + completedAt
    expect(call.data.status).toBe("failed");
    expect(call.data.lastError).toBe("server restart");
    expect(call.data.completedAt).toBeInstanceOf(Date);
  });

  it("is a no-op when there are no orphaned rows (count=0)", async () => {
    syncJobMocks.updateMany.mockResolvedValue({ count: 0 });

    const count = await recoverOrphanedJobs();

    expect(count).toBe(0);
    expect(syncJobMocks.updateMany).toHaveBeenCalledTimes(1);
  });
});
