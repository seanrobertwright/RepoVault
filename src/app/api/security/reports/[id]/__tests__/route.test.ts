// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" }, accessToken: "tok" }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      findFirst: vi.fn().mockResolvedValue({
        id: "rpt-1",
        userId: "user-1",
        repoName: "test/repo",
        repoUrl: "https://github.com/test/repo",
        status: "completed",
        score: 85,
        grade: "healthy",
        findings: "[]",
      }),
      delete: vi.fn().mockResolvedValue({}),
    },
  },
}));

import { GET, DELETE } from "../route";
import { NextRequest } from "next/server";

function makeRequest(method: string) {
  return new NextRequest("http://localhost/api/security/reports/rpt-1", { method });
}

const routeContext = { params: Promise.resolve({ id: "rpt-1" }) };

describe("GET /api/security/reports/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns report detail for authenticated user", async () => {
    const res = await GET(makeRequest("GET"), routeContext);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe("rpt-1");
  });

  it("returns 404 for non-existent report", async () => {
    const { prisma } = await import("@/lib/prisma");
    (prisma.securityReport.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const res = await GET(makeRequest("GET"), routeContext);
    expect(res.status).toBe(404);
  });

  it("returns 401 for unauthenticated user", async () => {
    const { auth } = await import("@/lib/auth");
    (auth as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const res = await GET(makeRequest("GET"), routeContext);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/security/reports/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("deletes report and returns 200", async () => {
    const res = await DELETE(makeRequest("DELETE"), routeContext);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });

  it("returns 404 for non-existent report", async () => {
    const { prisma } = await import("@/lib/prisma");
    (prisma.securityReport.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const res = await DELETE(makeRequest("DELETE"), routeContext);
    expect(res.status).toBe(404);
  });
});
