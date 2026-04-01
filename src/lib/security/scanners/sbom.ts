import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "@octokit/rest";

const TEST_ID = "sbom";
const TEST_NAME = "SBOM / Dependency Inventory";

export async function scanSbom(octokit: Octokit, owner: string, repo: string): Promise<Finding[]> {
  try {
    const { data } = await octokit.rest.dependencyGraph.exportSbom({ owner, repo });
    const packages = data?.sbom?.packages || [];
    const totalCount = packages.length;

    // Count by ecosystem from purl
    const ecosystems: Record<string, number> = {};
    for (const pkg of packages) {
      const purl = pkg.externalRefs?.find((r: { referenceType: string }) => r.referenceType === "purl")?.referenceLocator || "";
      const eco = purl.match(/^pkg:([^/]+)/)?.[1] || "unknown";
      ecosystems[eco] = (ecosystems[eco] || 0) + 1;
    }

    const summary = Object.entries(ecosystems)
      .sort(([, a], [, b]) => b - a)
      .map(([eco, count]) => `${eco}: ${count}`)
      .join(", ");

    return [createFinding(TEST_ID, TEST_NAME, "info",
      `${totalCount} dependencies found (${summary})`)];
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) return [createFinding(TEST_ID, TEST_NAME, "info", "SBOM export is not available for this repository")];
    if (status === 403) return [createFinding(TEST_ID, TEST_NAME, "info", "Insufficient permissions to export SBOM")];
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
