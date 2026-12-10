// @vitest-environment node
import { describe, it, expect } from "vitest";
import type { Octokit } from "octokit";
import { scanCodeScanning } from "../code-scanning";

function mockOctokit(alerts: unknown[], error?: { status: number }) {
  return {
    rest: {
      codeScanning: {
        listAlertsForRepo: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: alerts }),
      },
    },
  } as unknown as Octokit;
}

describe("scanCodeScanning", () => {
  it("transforms alerts with tool name and rule ID", async () => {
    const findings = await scanCodeScanning(mockOctokit([{
      rule: { id: "js/xss", severity: "error", description: "Cross-site scripting" },
      tool: { name: "CodeQL" },
      most_recent_instance: { location: { path: "src/app.ts", start_line: 42 } },
    }]), "owner", "repo");
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain("CodeQL");
    expect(findings[0].message).toContain("js/xss");
  });

  it("handles 404 gracefully", async () => {
    const findings = await scanCodeScanning(mockOctokit([], { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
  });
});
