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

const mockGetLocalScanner = vi.fn();
const mockGetGitHubScanner = vi.fn();
vi.mock("../scanners", () => ({
  getLocalScanner: (...args: unknown[]) => mockGetLocalScanner(...args),
  getGitHubScanner: (...args: unknown[]) => mockGetGitHubScanner(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { runScanOrchestrator } from "../orchestrator";
import { prisma } from "@/lib/prisma";
import { cloneToQuarantine } from "../clone";

function lastUpdate() {
  const calls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
  return calls[calls.length - 1][0];
}

function lastUpdateFindings(): unknown[] {
  const data = lastUpdate().data;
  return JSON.parse(data.findings);
}

const baseInput = {
  reportId: "test-report",
  repoUrl: "https://github.com/test/repo",
  repoName: "test/repo",
  isExternal: false,
  selectedTests: ["secrets"],
  userId: "user-1",
};

describe("runScanOrchestrator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: local scanner returns one high finding
    mockGetLocalScanner.mockReturnValue(async () => [
      { testId: "secrets", testName: "Secrets Detection", severity: "high", message: "Found a secret" },
    ]);
    mockGetGitHubScanner.mockReturnValue(null);
  });

  it("updates report status to running then completed", async () => {
    await runScanOrchestrator(baseInput);

    const updateCalls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
    expect(updateCalls[0][0].data.status).toBe("running");
    const last = lastUpdate();
    expect(last.data.status).toBe("completed");
    expect(last.data.score).toBeTypeOf("number");
  });

  // Bug 2: skipped GitHub scans must be marked failed, not passed
  it("marks skipped GitHub scans as failed when no octokit", async () => {
    mockGetLocalScanner.mockReturnValue(null);
    mockGetGitHubScanner.mockReturnValue(async () => []);

    await runScanOrchestrator({
      ...baseInput,
      selectedTests: ["dependabot"],
      octokit: undefined,
    });

    const last = lastUpdate();
    expect(last.data.status).toBe("completed");
    expect(last.data.testsFailed).toBe(1);
    expect(last.data.testsPassed).toBe(0);
    const findings = lastUpdateFindings();
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ testId: "dependabot", severity: "medium" }),
      ])
    );
  });

  // Bug 3: scanner errors must produce error findings, not be swallowed
  it("pushes error finding when local scanner throws", async () => {
    mockGetLocalScanner.mockReturnValue(async () => {
      throw new Error("segfault in scanner");
    });

    await runScanOrchestrator(baseInput);

    const last = lastUpdate();
    expect(last.data.status).toBe("completed");
    expect(last.data.testsFailed).toBe(1);
    const findings = lastUpdateFindings();
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          testId: "secrets",
          severity: "high",
          message: expect.stringContaining("segfault in scanner"),
        }),
      ])
    );
  });

  // Bug 4: clone failure produces diagnostic findings for all local tests
  it("produces clone-failure findings for all local tests", async () => {
    (cloneToQuarantine as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("git: not found")
    );

    await runScanOrchestrator({
      ...baseInput,
      selectedTests: ["secrets", "executables"],
    });
    // Both should get local scanner lookups
    mockGetLocalScanner.mockReturnValue(async () => []);

    const last = lastUpdate();
    expect(last.data.status).toBe("completed");
    const findings = lastUpdateFindings();
    const cloneFindings = findings.filter((f) =>
      (f as { message: string }).message.includes("clone failed")
    );
    expect(cloneFindings.length).toBeGreaterThanOrEqual(1);
    expect(cloneFindings[0]).toEqual(
      expect.objectContaining({
        severity: "high",
        remediation: expect.stringContaining("git"),
      })
    );
  });

  // Bug 5: invalid test IDs are detected and reported
  it("reports unknown test IDs as high-severity findings", async () => {
    mockGetLocalScanner.mockReturnValue(null);
    mockGetGitHubScanner.mockReturnValue(null);

    await runScanOrchestrator({
      ...baseInput,
      selectedTests: ["nonexistent-test"],
    });

    const last = lastUpdate();
    expect(last.data.status).toBe("completed");
    expect(last.data.testsFailed).toBe(1);
    const findings = lastUpdateFindings();
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          testId: "nonexistent-test",
          severity: "high",
          message: expect.stringContaining("does not exist"),
        }),
      ])
    );
  });

  // Bug 7: invalid repoName skips GitHub scans with error
  it("skips GitHub scans when repoName is not owner/repo format", async () => {
    mockGetLocalScanner.mockReturnValue(null);
    mockGetGitHubScanner.mockReturnValue(async () => []);

    await runScanOrchestrator({
      ...baseInput,
      repoName: "just-a-name",
      selectedTests: ["dependabot"],
      octokit: {},
    });

    const last = lastUpdate();
    expect(last.data.testsFailed).toBe(1);
    const findings = lastUpdateFindings();
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          testId: "dependabot",
          severity: "high",
          message: expect.stringContaining("invalid repository name"),
        }),
      ])
    );
  });

  // Verify grade is never optimistically "healthy" for failed scans
  it("does not grade healthy when all tests failed", async () => {
    mockGetLocalScanner.mockReturnValue(async () => [
      { testId: "secrets", testName: "Secrets", severity: "critical", message: "leaked key" },
    ]);

    await runScanOrchestrator(baseInput);

    const last = lastUpdate();
    expect(last.data.grade).not.toBe("healthy");
  });
});
