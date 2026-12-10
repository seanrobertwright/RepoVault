// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" } }),
  getGitHubAccessToken: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: "rpt-1" }),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  },
}));

vi.mock("@/lib/security/orchestrator", () => ({
  runScanOrchestrator: vi.fn().mockResolvedValue(undefined),
}));

import { GET, POST } from "../route";
import { NextRequest } from "next/server";

function makeRequest(method: string, body?: Record<string, unknown>, params?: string) {
  const url = `http://localhost/api/security/reports${params ? `?${params}` : ""}`;
  return new NextRequest(url, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
}

describe("GET /api/security/reports", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns reports list for authenticated user", async () => {
    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(200);
  });

  it("returns 401 for unauthenticated user", async () => {
    const { auth } = await import("@/lib/auth");
    (auth as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(401);
  });
});

describe("POST /api/security/reports", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("creates a report and returns 201", async () => {
    const res = await POST(makeRequest("POST", {
      repoName: "test/repo",
      repoUrl: "https://github.com/test/repo",
      isExternal: false,
      preset: "full",
      selectedTests: ["secrets", "license"],
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBe("rpt-1");
  });

  it("returns 429 when concurrency limit reached", async () => {
    const { prisma } = await import("@/lib/prisma");
    (prisma.securityReport.count as ReturnType<typeof vi.fn>).mockResolvedValueOnce(2);
    const res = await POST(makeRequest("POST", {
      repoName: "test/repo",
      repoUrl: "https://github.com/test/repo",
      isExternal: false,
      preset: "full",
      selectedTests: ["secrets"],
    }));
    expect(res.status).toBe(429);
  });
});
