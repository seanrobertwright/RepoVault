import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

interface FetchResult<T> {
  data: T;
  status: "ok" | "not_enabled" | "no_access" | "error";
  message?: string;
}

async function fetchWithStatus<T>(
  fn: () => Promise<T>,
  fallback: T
): Promise<FetchResult<T>> {
  try {
    const data = await fn();
    return { data, status: "ok" };
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 403) {
      return {
        data: fallback,
        status: "no_access",
        message: "Insufficient permissions or feature not enabled for this repository",
      };
    }
    if (status === 404) {
      return {
        data: fallback,
        status: "not_enabled",
        message: "Feature not enabled for this repository",
      };
    }
    return {
      data: fallback,
      status: "error",
      message: `GitHub API error: ${status || "unknown"}`,
    };
  }
}

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo required" },
      { status: 400 }
    );
  }

  const [dependabotResult, codeScanningResult, sbomResult] = await Promise.all([
    fetchWithStatus(
      () =>
        octokit.rest.dependabot
          .listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
          .then((r) => r.data),
      [] as Array<Record<string, unknown>>
    ),
    fetchWithStatus(
      () =>
        octokit.rest.codeScanning
          .listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
          .then((r) => r.data),
      [] as Array<Record<string, unknown>>
    ),
    fetchWithStatus(
      () =>
        octokit.rest.dependencyGraph
          .exportSbom({ owner, repo })
          .then((r) => r.data),
      null
    ),
  ]);

  const dependabotAlerts = dependabotResult.data;
  const codeScanning = codeScanningResult.data;
  const sbomData = sbomResult.data;

  // Summarize by severity
  const severityCounts: Record<string, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const alert of dependabotAlerts as Array<{
    security_vulnerability?: { severity: string };
  }>) {
    const sev = alert.security_vulnerability?.severity || "low";
    severityCounts[sev] = (severityCounts[sev] || 0) + 1;
  }

  return NextResponse.json({
    dependabot: {
      status: dependabotResult.status,
      message: dependabotResult.message,
      total: dependabotAlerts.length,
      bySeverity: severityCounts,
      alerts: (dependabotAlerts as Array<Record<string, unknown>>)
        .slice(0, 20)
        .map((a: Record<string, unknown>) => ({
          number: a.number,
          state: a.state,
          package: (a.security_vulnerability as Record<string, unknown>)
            ?.package,
          severity: (a.security_vulnerability as Record<string, unknown>)
            ?.severity,
          summary: (a.security_advisory as Record<string, unknown>)?.summary,
          url: a.html_url,
        })),
    },
    codeScanning: {
      status: codeScanningResult.status,
      message: codeScanningResult.message,
      total: codeScanning.length,
      alerts: (codeScanning as Array<Record<string, unknown>>)
        .slice(0, 20)
        .map((a: Record<string, unknown>) => ({
          number: a.number,
          state: a.state,
          rule: (a.rule as Record<string, unknown>)?.description,
          severity: (a.rule as Record<string, unknown>)?.severity,
          tool: (a.tool as Record<string, unknown>)?.name,
          url: a.html_url,
        })),
    },
    sbom: sbomData
      ? {
          status: sbomResult.status,
          message: sbomResult.message,
          packages: (
            (sbomData as Record<string, unknown>).sbom as Record<string, unknown>
          )?.packages
            ? (
                (
                  (sbomData as Record<string, unknown>).sbom as Record<
                    string,
                    unknown
                  >
                ).packages as Array<Record<string, unknown>>
              ).map((pkg) => {
                const rawName = (pkg.name as string) || "";
                const version = (pkg.versionInfo as string) || "unknown";
                const externalRefs =
                  (pkg.externalRefs as Array<Record<string, unknown>>) || [];
                const purlRef = externalRefs.find(
                  (r) => r.referenceType === "purl"
                );
                let ecosystem = "unknown";
                const packageName = rawName;
                if (purlRef) {
                  const purl = (purlRef.referenceLocator as string) || "";
                  const match = purl.match(/^pkg:([^/]+)\//);
                  if (match) ecosystem = match[1];
                }
                return { name: packageName, version, ecosystem };
              })
            : [],
        }
      : { status: sbomResult.status, message: sbomResult.message, packages: [] },
  });
});
