// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, enqueueSyncMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  enqueueSyncMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: authMock,
}));
vi.mock("@/lib/graph/sync", () => ({
  enqueueSync: enqueueSyncMock,
}));

import { POST } from "@/app/api/sync/repo/[owner]/[name]/route";
import { SyncAlreadyInFlightError } from "@/lib/graph/types";

function makeRequest() {
  return new Request("http://localhost/api/sync/repo/o/n", { method: "POST" });
}

function makeParams(owner = "o", name = "n") {
  return { params: Promise.resolve({ owner, name }) };
}

beforeEach(() => {
  authMock.mockReset();
  enqueueSyncMock.mockReset();
});

describe("POST /api/sync/repo/[owner]/[name]", () => {
  it("returns 202 with {jobId} when authenticated and repo is enqueued", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    enqueueSyncMock.mockResolvedValue({ jobId: "job-42" });

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(202);
    expect(body).toEqual({ jobId: "job-42" });
    expect(enqueueSyncMock).toHaveBeenCalledWith({
      userId: "user-1",
      owner: "o",
      name: "n",
      kind: "full",
    });
  });

  it("returns 401 when no session is present", async () => {
    authMock.mockResolvedValue(null);

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ error: "Unauthorized" });
    expect(enqueueSyncMock).not.toHaveBeenCalled();
  });

  it("returns 404 with the error message when enqueueSync throws 'Repo not found'", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    enqueueSyncMock.mockRejectedValue(new Error("Repo not found: o/n"));

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Repo not found: o/n");
  });

  it("returns 409 with {existingJobId} when a sync is already in flight", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    enqueueSyncMock.mockRejectedValue(
      new SyncAlreadyInFlightError("existing-job-1")
    );

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({
      error: "Sync already in flight",
      existingJobId: "existing-job-1",
    });
  });

  it("returns 500 with the error message on unexpected failure", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    enqueueSyncMock.mockRejectedValue(new Error("database unreachable"));

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("database unreachable");
  });
});
