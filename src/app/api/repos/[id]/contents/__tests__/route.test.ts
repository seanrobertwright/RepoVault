// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  auth: async () => ({
    accessToken: "test-token",
    user: { id: "user-1" },
  }),
  getGitHubAccessToken: async () => "test-token",
}));

const fetchGitHubMock = vi.fn();
vi.mock("@/lib/github", () => ({
  fetchGitHub: (...args: unknown[]) => fetchGitHubMock(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repo: {
      findUnique: vi.fn().mockResolvedValue({ owner: "octo", name: "hello" }),
    },
  },
  pragmasApplied: Promise.resolve(),
}));

import { GET } from "../route";

const params = Promise.resolve({ id: "repo-1" });

describe("GET /api/repos/[id]/contents (HARD-11)", () => {
  beforeEach(() => {
    fetchGitHubMock.mockReset();
  });

  it("rejects a path containing '..' with 400 before any GitHub call", async () => {
    const req = new NextRequest(
      "http://localhost/api/repos/repo-1/contents?path=../../etc/passwd"
    );
    const res = await GET(req, { params });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid path");
    expect(fetchGitHubMock).not.toHaveBeenCalled();
  });

  it("resolves a legit nested path, preserving slashes", async () => {
    fetchGitHubMock.mockResolvedValue({
      ok: true,
      json: async () => ({ name: "page.tsx", path: "src/app/page.tsx" }),
    });
    const req = new NextRequest(
      "http://localhost/api/repos/repo-1/contents?path=src/app/page.tsx"
    );
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
    expect(fetchGitHubMock).toHaveBeenCalledTimes(1);
    const [url] = fetchGitHubMock.mock.calls[0];
    expect(url).toContain("/contents/src/app/page.tsx");
  });
});
