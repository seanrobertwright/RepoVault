// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" }, accessToken: "tok" }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      findFirst: vi.fn(),
    },
  },
}));

import { GET } from "../route";
import { prisma } from "@/lib/prisma";
import { NextRequest } from "next/server";

function makeRequest() {
  return new NextRequest("http://localhost/api/security/reports/rpt-1/status", { method: "GET" });
}

const routeContext = { params: Promise.resolve({ id: "rpt-1" }) };

describe("GET /api/security/reports/[id]/status", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns status fields for running report", async () => {
    (prisma.securityReport.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: "running",
      completedTests: 3,
      totalTests: 9,
      score: null,
      grade: null,
    });

    const res = await GET(makeRequest(), routeContext);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("running");
    expect(data.completedTests).toBe(3);
    expect(data.totalTests).toBe(9);
  });

  it("returns full data for completed report", async () => {
    (prisma.securityReport.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: "completed",
      completedTests: 9,
      totalTests: 9,
      score: 85,
      grade: "healthy",
    });

    const res = await GET(makeRequest(), routeContext);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("completed");
    expect(data.score).toBe(85);
    expect(data.grade).toBe("healthy");
  });
});
