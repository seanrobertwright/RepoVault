import { describe, it, expect } from "vitest";
import nextConfig from "../../next.config";
import { securityHeaders } from "@/shell/headers";

describe("next.config", () => {
  it("keeps output as standalone (no config regression)", () => {
    expect(nextConfig.output).toBe("standalone");
  });

  it("keeps `next dev` from writing into the tracked AGENTS.md", () => {
    expect(nextConfig.agentRules).toBe(false);
    expect(nextConfig.experimental?.agentUpgrade).toBe(false);
  });

  it("sends the shared security headers with every answer, unchanged", async () => {
    expect(await nextConfig.headers!()).toEqual([
      {
        source: "/(.*)",
        headers: Object.entries(securityHeaders()).map(([key, value]) => ({ key, value })),
      },
    ]);
  });
});
