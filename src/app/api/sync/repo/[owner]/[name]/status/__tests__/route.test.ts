// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, prismaMocks } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMocks: {
    repo: { findFirst: vi.fn() },
    syncJob: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: authMock,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: prismaMocks,
  pragmasApplied: Promise.resolve(),
}));

import { GET } from "@/app/api/sync/repo/[owner]/[name]/status/route";

function makeRequest() {
  return new Request("http://localhost/api/sync/repo/o/n/status");
}

function makeParams(owner = "o", name = "n") {
  return { params: Promise.resolve({ owner, name }) };
}

beforeEach(() => {
  authMock.mockReset();
  prismaMocks.repo.findFirst.mockReset();
  prismaMocks.syncJob.findFirst.mockReset();
});

describe("GET /api/sync/repo/[owner]/[name]/status", () => {
  it("returns the latest SyncJob {status, progress, total, lastError}", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncJob.findFirst.mockResolvedValue({
      status: "running",
      progress: 42,
      total: 1200,
      lastError: null,
    });

    const res = await GET(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: "running",
      progress: 42,
      total: 1200,
      lastError: null,
    });
    // Scoped to current user's repo.
    expect(prismaMocks.repo.findFirst).toHaveBeenCalledWith({
      where: { fullName: "o/n", userId: "user-1" },
      select: { id: true },
    });
    // Order by startedAt desc — always returns the newest job.
    const jobCall = prismaMocks.syncJob.findFirst.mock.calls[0][0];
    expect(jobCall.orderBy).toEqual({ startedAt: "desc" });
  });

  it("returns synthetic 'idle' status when no SyncJob row exists", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    prismaMocks.repo.findFirst.mockResolvedValue({ id: "repo-1" });
    prismaMocks.syncJob.findFirst.mockResolvedValue(null);

    const res = await GET(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: "idle",
      progress: 0,
      total: null,
      lastError: null,
    });
  });

  it("returns 401 when no session is present", async () => {
    authMock.mockResolvedValue(null);

    const res = await GET(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ error: "Unauthorized" });
    expect(prismaMocks.repo.findFirst).not.toHaveBeenCalled();
  });

  it("returns 404 when the repo is not owned by the authenticated user", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    prismaMocks.repo.findFirst.mockResolvedValue(null);

    const res = await GET(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Repo not found");
    expect(prismaMocks.syncJob.findFirst).not.toHaveBeenCalled();
  });
});
