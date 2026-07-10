// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, findUniqueMock, upsertMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findUniqueMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    userSettings: { findUnique: findUniqueMock, upsert: upsertMock },
  },
}));

import { GET, PUT } from "@/app/api/settings/sync/route";

function makePut(body: unknown) {
  return new Request("http://localhost/api/settings/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

beforeEach(() => {
  authMock.mockReset();
  findUniqueMock.mockReset();
  upsertMock.mockReset();
});

describe("GET /api/settings/sync (graphStalenessMs)", () => {
  it("returns 401 when no session", async () => {
    authMock.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("returns graphStalenessMs === 300000 when the row is null (default)", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    findUniqueMock.mockResolvedValue(null);
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.graphStalenessMs).toBe(300000);
  });

  it("returns the stored graphStalenessMs when present", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    findUniqueMock.mockResolvedValue({ graphStalenessMs: 60000 });
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.graphStalenessMs).toBe(60000);
  });
});

describe("PUT /api/settings/sync (graphStalenessMs)", () => {
  it("returns 401 when no session and never calls upsert", async () => {
    authMock.mockResolvedValue(null);
    const res = await PUT(makePut({ graphStalenessMs: 900000 }));
    expect(res.status).toBe(401);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("persists a valid preset and echoes it back (round-trip)", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    upsertMock.mockResolvedValue({ graphStalenessMs: 900000 });
    const res = await PUT(makePut({ graphStalenessMs: 900000 }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.graphStalenessMs).toBe(900000);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "u1" },
        update: expect.objectContaining({ graphStalenessMs: 900000 }),
      })
    );
  });

  it("rejects a negative graphStalenessMs with 400 and never calls upsert", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    const res = await PUT(makePut({ graphStalenessMs: -1 }));
    expect(res.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("rejects a non-preset number with 400", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    const res = await PUT(makePut({ graphStalenessMs: 1234 }));
    expect(res.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
