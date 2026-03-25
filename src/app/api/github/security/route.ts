import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  // Fetch dependency graph, security alerts, and SBOM in parallel
  const [dependabotAlerts, codeScanning, sbomData] = await Promise.all([
    octokit.rest.dependabot.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data)
      .catch(() => []),
    octokit.rest.codeScanning.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data)
      .catch(() => []),
    octokit.rest.dependencyGraph.exportSbom({ owner, repo })
      .then(r => r.data)
      .catch(() => null),
  ]);

  // Summarize by severity
  const severityCounts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const alert of dependabotAlerts as Array<{ security_vulnerability?: { severity: string } }>) {
    const sev = alert.security_vulnerability?.severity || "low";
    severityCounts[sev] = (severityCounts[sev] || 0) + 1;
  }

  return NextResponse.json({
    dependabot: {
      total: dependabotAlerts.length,
      bySeverity: severityCounts,
      alerts: (dependabotAlerts as Array<Record<string, unknown>>).slice(0, 20).map((a: Record<string, unknown>) => ({
        number: a.number,
        state: a.state,
        package: (a.security_vulnerability as Record<string, unknown>)?.package,
        severity: (a.security_vulnerability as Record<string, unknown>)?.severity,
        summary: (a.security_advisory as Record<string, unknown>)?.summary,
        url: a.html_url,
      })),
    },
    codeScanning: {
      total: codeScanning.length,
      alerts: (codeScanning as Array<Record<string, unknown>>).slice(0, 20).map((a: Record<string, unknown>) => ({
        number: a.number,
        state: a.state,
        rule: (a.rule as Record<string, unknown>)?.description,
        severity: (a.rule as Record<string, unknown>)?.severity,
        tool: (a.tool as Record<string, unknown>)?.name,
        url: a.html_url,
      })),
    },
    sbom: sbomData ? {
      packages: ((sbomData as Record<string, unknown>).sbom as Record<string, unknown>)?.packages
        ? (((sbomData as Record<string, unknown>).sbom as Record<string, unknown>).packages as Array<Record<string, unknown>>).map((pkg) => {
            // SPDX package format: name is "ecosystem:package" or just "package"
            const rawName = (pkg.name as string) || "";
            const version = (pkg.versionInfo as string) || "unknown";
            // Try to extract ecosystem from externalRefs or SPDXID
            const externalRefs = (pkg.externalRefs as Array<Record<string, unknown>>) || [];
            const purlRef = externalRefs.find(r => r.referenceType === "purl");
            let ecosystem = "unknown";
            let packageName = rawName;
            if (purlRef) {
              const purl = (purlRef.referenceLocator as string) || "";
              // purl format: pkg:ecosystem/namespace/name@version
              const match = purl.match(/^pkg:([^/]+)\//);
              if (match) ecosystem = match[1];
            }
            return { name: packageName, version, ecosystem };
          })
        : [],
    } : null,
  });
});
