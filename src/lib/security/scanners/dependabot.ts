import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "octokit";

const TEST_ID = "dependabot";
const TEST_NAME = "Dependabot Vulnerabilities";

export async function scanDependabot(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<Finding[]> {
  try {
    const { data: alerts } = await octokit.rest.dependabot.listAlertsForRepo({
      owner,
      repo,
      state: "open",
      per_page: 100,
    });

    return alerts.map((alert) => {
      const vuln = alert.security_vulnerability;
      const severity = (vuln?.severity || "medium") as Finding["severity"];
      const pkg = vuln?.package?.name || "unknown";
      const advisory = alert.security_advisory;

      return createFinding(TEST_ID, TEST_NAME, severity, `${advisory?.summary || "Vulnerability"} in ${pkg}`, {
        file: vuln?.package?.ecosystem || undefined,
        remediation: advisory?.description?.substring(0, 200) || `Update ${pkg} to a patched version`,
      });
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) {
      return [createFinding(TEST_ID, TEST_NAME, "info", "Dependabot is not enabled for this repository")];
    }
    if (status === 403) {
      const msg = (err as { message?: string }).message || "";
      const detail = msg.toLowerCase().includes("not enabled")
        ? "Dependabot alerts are not enabled for this repository"
        : "Insufficient permissions to access Dependabot alerts — ensure Dependabot is enabled in repo Settings > Security";
      return [createFinding(TEST_ID, TEST_NAME, "info", detail)];
    }
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
