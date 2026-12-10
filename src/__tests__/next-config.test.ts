import { describe, it, expect } from "vitest";
import nextConfig from "../../next.config";

describe("next.config devIndicators (D-07)", () => {
  it("repositions the Next.js dev-tools overlay to bottom-right (or disables it)", () => {
    // devIndicators is a dev-only framework overlay setting. Accept either the
    // repositioned object form or an explicit `false` (disabled) — both clear
    // the pill from the bottom-left nav.
    const di = nextConfig.devIndicators;
    if (di === false) {
      expect(di).toBe(false);
    } else {
      expect(di).toBeDefined();
      expect((di as { position?: string }).position).toBe("bottom-right");
    }
  });

  it("keeps output as standalone (no config regression)", () => {
    expect(nextConfig.output).toBe("standalone");
  });

  it("keeps `next dev` from writing into the tracked AGENTS.md", () => {
    expect(nextConfig.agentRules).toBe(false);
    expect(nextConfig.experimental?.agentUpgrade).toBe(false);
  });

  it("still emits the Content-Security-Policy header", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const headerRules = await nextConfig.headers!();
    const cspHeader = headerRules
      .flatMap((rule) => rule.headers)
      .find((h) => h.key === "Content-Security-Policy");
    expect(cspHeader).toBeDefined();
    expect(cspHeader?.value).toContain("default-src 'self'");
  });
});
