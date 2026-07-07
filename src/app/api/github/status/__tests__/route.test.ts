// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  auth: async () => ({
    accessToken: "test-token",
    user: { id: "user-1" },
  }),
  getGitHubAccessToken: async () => "test-token",
}));

import { GET } from "../route";

function makeRequest(repos: string) {
  return new NextRequest(
    `http://localhost/api/github/status?repos=${encodeURIComponent(repos)}`
  );
}

describe("GET /api/github/status (HARD-11)", () => {
  it("rejects more than 100 repos with 400", async () => {
    const repos = Array.from({ length: 101 }, (_, i) => `owner/repo${i}`).join(
      ","
    );
    const res = await GET(makeRequest(repos));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("100");
  });

  it("rejects a malformed owner/repo entry with 400", async () => {
    const res = await GET(makeRequest("owner/repo,not-a-valid-entry"));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid repo identifier");
  });
});
