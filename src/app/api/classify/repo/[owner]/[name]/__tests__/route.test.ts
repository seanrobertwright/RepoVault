// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, findFirstMock, runClassifierMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findFirstMock: vi.fn(),
  runClassifierMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: authMock,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    repo: { findFirst: findFirstMock },
  },
}));
vi.mock("../classifier-import", () => ({
  runClassifierDeferred: runClassifierMock,
}));

import { POST } from "@/app/api/classify/repo/[owner]/[name]/route";

function makeRequest() {
  return new Request("http://localhost/api/classify/repo/o/n", { method: "POST" });
}
function makeParams(owner = "o", name = "n") {
  return { params: Promise.resolve({ owner, name }) };
}

beforeEach(() => {
  authMock.mockReset();
  findFirstMock.mockReset();
  runClassifierMock.mockReset();
});

describe("POST /api/classify/repo/[owner]/[name]", () => {
  it("returns 401 when no session", async () => {
    authMock.mockResolvedValue(null);
    const res = await POST(makeRequest(), makeParams());
    expect(res.status).toBe(401);
    expect(findFirstMock).not.toHaveBeenCalled();
  });

  it("returns 404 when user does not own the repo", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    findFirstMock.mockResolvedValue(null);
    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();
    expect(res.status).toBe(404);
    expect(body.error).toMatch(/not found/i);
    expect(runClassifierMock).not.toHaveBeenCalled();
  });

  it("returns 202 {accepted, repoId} and schedules runClassifier via queueMicrotask", async () => {
    authMock.mockResolvedValue({ user: { id: "u1" } });
    findFirstMock.mockResolvedValue({ id: "repo-42" });
    runClassifierMock.mockResolvedValue(undefined);

    const res = await POST(makeRequest(), makeParams());
    const body = await res.json();

    expect(res.status).toBe(202);
    expect(body).toEqual({ accepted: true, repoId: "repo-42" });

    // runClassifier is scheduled but NOT awaited — flush microtasks
    await new Promise((resolve) => setImmediate(resolve));
    expect(runClassifierMock).toHaveBeenCalledWith({ repoId: "repo-42", userId: "u1" });

    // Ownership gate: findFirst scoped to userId
    expect(findFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ fullName: "o/n", userId: "u1" }),
      })
    );
  });
});
