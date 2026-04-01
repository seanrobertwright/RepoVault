import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "@octokit/rest";

const TEST_ID = "code-scanning";
const TEST_NAME = "Code Scanning Alerts";

const SEVERITY_MAP: Record<string, Finding["severity"]> = {
  error: "high", warning: "medium", note: "low",
};

export async function scanCodeScanning(octokit: Octokit, owner: string, repo: string): Promise<Finding[]> {
  try {
    const { data: alerts } = await octokit.rest.codeScanning.listAlertsForRepo({
      owner, repo, state: "open", per_page: 100,
    });
    return alerts.map((alert) => {
      const severity = SEVERITY_MAP[alert.rule?.severity || "note"] || "medium";
      const tool = alert.tool?.name || "unknown";
      const ruleId = alert.rule?.id || "";
      const loc = alert.most_recent_instance?.location;
      return createFinding(TEST_ID, TEST_NAME, severity,
        `[${tool}] ${ruleId}: ${alert.rule?.description || "Code scanning alert"}`, {
          file: loc?.path,
          line: loc?.start_line,
          remediation: `Review and fix the ${tool} finding for rule ${ruleId}.`,
        });
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) return [createFinding(TEST_ID, TEST_NAME, "info", "Code scanning is not enabled for this repository")];
    if (status === 403) return [createFinding(TEST_ID, TEST_NAME, "info", "Insufficient permissions to access code scanning alerts")];
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
