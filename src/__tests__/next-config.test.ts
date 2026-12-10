import { describe, it, expect } from "vitest";
import nextConfig from "../../next.config";
import { securityHeaders } from "@/shell/security-headers";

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

  // The pages of Next.js start from inline scripts that differ on every page.
  it("sends the shared security headers, and loosens only the rule for scripts", async () => {
    const rules = await nextConfig.headers!();
    expect(rules.map((rule) => rule.source)).toEqual(["/(.*)"]);
    const headers = Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]));
    const { "content-security-policy": policy, ...others } = headers;
    expect(others).toEqual({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
    });

    const byName = (text: string) =>
      Object.fromEntries(text.split("; ").map((rule) => [rule.split(" ")[0], rule]));
    const shared = byName(securityHeaders()["content-security-policy"]);
    expect(byName(policy)).toEqual({
      ...shared,
      "script-src": "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    });
  });
});
