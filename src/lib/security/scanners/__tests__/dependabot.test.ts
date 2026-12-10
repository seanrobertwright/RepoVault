// @vitest-environment node
import { describe, it, expect } from "vitest";
import type { Octokit } from "octokit";
import { scanDependabot } from "../dependabot";

function mockOctokit(alerts: unknown[], error?: { status: number }) {
  return {
    rest: {
      dependabot: {
        listAlertsForRepo: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: alerts }),
      },
    },
  } as unknown as Octokit;
}

describe("scanDependabot", () => {
  it("transforms alerts into findings with correct severity", async () => {
    const findings = await scanDependabot(mockOctokit([{
      security_vulnerability: { severity: "high", package: { name: "lodash", ecosystem: "npm" } },
      security_advisory: { summary: "Prototype Pollution in lodash", description: "Update to 4.17.21" },
    }]), "owner", "repo");
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe("high");
    expect(findings[0].message).toContain("lodash");
  });

  it("returns info finding for 404 (not enabled)", async () => {
    const findings = await scanDependabot(mockOctokit([], { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
    expect(findings[0].message).toContain("not enabled");
  });

  it("returns info finding for 403 (no access)", async () => {
    const findings = await scanDependabot(mockOctokit([], { status: 403 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
    expect(findings[0].message).toContain("permissions");
  });

  it("returns empty for no alerts", async () => {
    const findings = await scanDependabot(mockOctokit([]), "owner", "repo");
    expect(findings).toHaveLength(0);
  });
});
