// @vitest-environment node
import { describe, it, expect } from "vitest";
import type { Octokit } from "octokit";
import { scanSbom } from "../sbom";

function mockOctokit(sbom: unknown, error?: { status: number }) {
  return {
    rest: {
      dependencyGraph: {
        exportSbom: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: sbom }),
      },
    },
  } as unknown as Octokit;
}

describe("scanSbom", () => {
  it("summarizes dependency count by ecosystem", async () => {
    const findings = await scanSbom(mockOctokit({
      sbom: { packages: [
        { name: "lodash", SPDXID: "SPDXRef-npm-lodash", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/lodash@4.17.21" }] },
        { name: "express", SPDXID: "SPDXRef-npm-express", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/express@4.18.2" }] },
      ]},
    }), "owner", "repo");
    expect(findings.some((f) => f.severity === "info" && f.message.includes("2"))).toBe(true);
  });

  it("handles 404 gracefully", async () => {
    const findings = await scanSbom(mockOctokit(null, { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
  });
});
