// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock("../clone", () => ({
  cloneToQuarantine: vi.fn().mockResolvedValue("/tmp/fake-clone"),
  cleanupQuarantine: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../scanners", () => ({
  getLocalScanner: vi.fn().mockReturnValue(async () => [
    { testId: "secrets", testName: "Secrets Detection", severity: "high", message: "Found a secret" },
  ]),
  getGitHubScanner: vi.fn().mockReturnValue(async () => []),
}));

import { runScanOrchestrator } from "../orchestrator";
import { prisma } from "@/lib/prisma";

describe("runScanOrchestrator", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("updates report status to running then completed", async () => {
    await runScanOrchestrator({
      reportId: "test-report-1",
      repoUrl: "https://github.com/test/repo",
      repoName: "test/repo",
      isExternal: false,
      selectedTests: ["secrets"],
      userId: "user-1",
    });

    const updateCalls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
    // First call: status -> running
    expect(updateCalls[0][0].data.status).toBe("running");
    // Last call: status -> completed, score defined
    const lastCall = updateCalls[updateCalls.length - 1][0];
    expect(lastCall.data.status).toBe("completed");
    expect(lastCall.data.score).toBeTypeOf("number");
  });

  it("marks report as failed on error", async () => {
    const { cloneToQuarantine } = await import("../clone");
    (cloneToQuarantine as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("Clone failed"));

    await runScanOrchestrator({
      reportId: "test-report-2",
      repoUrl: "https://github.com/test/repo",
      repoName: "test/repo",
      isExternal: false,
      selectedTests: ["secrets"],
      userId: "user-1",
    });

    const updateCalls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
    const lastCall = updateCalls[updateCalls.length - 1][0];
    expect(lastCall.data.status).toBe("failed");
  });
});
