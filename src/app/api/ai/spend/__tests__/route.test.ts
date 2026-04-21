// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, aggregateMock, findUniqueMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  aggregateMock: vi.fn(),
  findUniqueMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: authMock,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    aIUsage: { aggregate: aggregateMock },
    userSettings: { findUnique: findUniqueMock },
  },
}));

import { GET } from "@/app/api/ai/spend/route";

beforeEach(() => {
  authMock.mockReset();
  aggregateMock.mockReset();
  findUniqueMock.mockReset();
});

describe("GET /api/ai/spend", () => {
  it("returns 401 when no session", async () => {
    authMock.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns {spendCents, capCents, resumesAt} for authenticated user", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    // 3 rows totaling costEstimate=0.25 → 25 cents
    aggregateMock.mockResolvedValue({ _sum: { costEstimate: 0.25 } });
    findUniqueMock.mockResolvedValue({ aiDailyCapCents: 1000 });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.spendCents).toBe(25);
    expect(body.capCents).toBe(1000);
    expect(typeof body.resumesAt).toBe("string");
    expect(new Date(body.resumesAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("returns spendCents=0 when no AIUsage rows exist", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    aggregateMock.mockResolvedValue({ _sum: { costEstimate: null } });
    findUniqueMock.mockResolvedValue(null);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.spendCents).toBe(0);
    expect(body.capCents).toBe(500); // default
  });
});
