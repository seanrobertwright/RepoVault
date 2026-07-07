// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: async () => null,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    collection: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
  pragmasApplied: Promise.resolve(),
}));

import { GET, PATCH, DELETE } from "../route";

const params = Promise.resolve({ id: "col-1" });

describe("GET/PATCH/DELETE /api/collections/[id] (HARD-05)", () => {
  it("GET returns 401 without a session", async () => {
    const res = await GET(new Request("http://localhost/api/collections/col-1") as unknown as Parameters<typeof GET>[0], { params });
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("PATCH returns 401 without a session", async () => {
    const req = new Request("http://localhost/api/collections/col-1", {
      method: "PATCH",
      body: JSON.stringify({ name: "new name" }),
    }) as unknown as Parameters<typeof PATCH>[0];
    const res = await PATCH(req, { params });
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("DELETE returns 401 without a session", async () => {
    const res = await DELETE(new Request("http://localhost/api/collections/col-1", { method: "DELETE" }) as unknown as Parameters<typeof DELETE>[0], { params });
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });
});
