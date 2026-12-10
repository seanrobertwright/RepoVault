// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mockAuth = vi.fn();
const mockGetGitHubAccessToken = vi.fn();
const mockCreateGitHubClient = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
  getGitHubAccessToken: (userId: string) => mockGetGitHubAccessToken(userId),
}));

vi.mock("@/lib/github-client", () => ({
  createGitHubClient: (token: string) => mockCreateGitHubClient(token),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { withGitHubSession } from "@/lib/with-github-session";

describe("withGitHubSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "user-1" } });
    mockGetGitHubAccessToken.mockResolvedValue("gho_test_token");
    mockCreateGitHubClient.mockReturnValue({ rest: {} });
  });

  it("returns 401 when there is no session user", async () => {
    mockAuth.mockResolvedValue(null);
    const handler = withGitHubSession(async () => NextResponse.json({ ok: true }));
    const res = await handler(new NextRequest("http://localhost/api/github/test"));
    expect(res.status).toBe(401);
  });

  it("forwards GitHub 4xx client errors with their HTTP status", async () => {
    const handler = withGitHubSession(async () => {
      throw Object.assign(new Error("Resource not accessible by integration"), { status: 403 });
    });
    const res = await handler(new NextRequest("http://localhost/api/github/test"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Resource not accessible by integration" });
  });

  it("returns 500 for unexpected non-4xx errors", async () => {
    const handler = withGitHubSession(async () => {
      throw new Error("boom");
    });
    const res = await handler(new NextRequest("http://localhost/api/github/test"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
  });
});
