"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useSecurityReports, useCreateReport } from "@/hooks/use-security-reports";
import { useToast } from "@/components/ui/toast";
import { ReportList } from "@/components/security/report-list";
import { NewReportDialog } from "@/components/security/new-report-dialog";
import { ReportStatusPoller } from "@/components/security/report-status-poller";
import type { SeverityCounts } from "@/lib/security/types";

export function SecurityReportsClient() {
  const [filters, setFilters] = useState({ search: "", status: "", age: "", sort: "worst" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stalenessDays, setStalenessDays] = useState(30);
  const [defaultPreset, setDefaultPreset] = useState("full");

  const searchParams = useSearchParams();
  const router = useRouter();

  const [hasInProgress, setHasInProgress] = useState(false);
  const { data: rawReports, isLoading } = useSecurityReports(filters, hasInProgress);
  const createReport = useCreateReport();
  const { showToast } = useToast();

  // Auto-open dialog when navigated with ?newReport=repoName
  useEffect(() => {
    const newReport = searchParams.get("newReport");
    if (newReport) {
      setDialogOpen(true);
      router.replace("/security");
    }
  }, [searchParams, router]);

  // Parse severityCounts from JSON strings for each report
  const reports = (rawReports || []).map((r: Record<string, unknown>) => ({
    ...r,
    severityCounts: r.severityCounts ? JSON.parse(r.severityCounts as string) as SeverityCounts : null,
  }));

  // Load settings on mount
  useEffect(() => {
    fetch("/api/settings/sync").then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        setStalenessDays(data.securityStalenessDays ?? 30);
        setDefaultPreset(data.securityDefaultPreset ?? "full");
      }
    }).catch(() => {});
  }, []);

  // Track in-progress report IDs for polling
  const inProgressIds = reports
    .filter((r: { status: string }) => r.status === "pending" || r.status === "running")
    .map((r: { id: string }) => r.id);

  // Enable fast polling while scans are in progress
  useEffect(() => {
    setHasInProgress(inProgressIds.length > 0);
  }, [inProgressIds.length]);

  const handleReportComplete = useCallback((id: string, repoName: string, success: boolean) => {
    if (success) {
      showToast({ type: "success", message: `Security report for ${repoName} is complete` });
    } else {
      showToast({ type: "error", message: `Security report for ${repoName} failed` });
    }
  }, [showToast]);

  const handleSubmit = useCallback(async (data: Parameters<typeof createReport.mutate>[0]) => {
    createReport.mutate(data);
    setDialogOpen(false);
  }, [createReport]);

  const handleRedo = useCallback((report: { repoName: string; repoUrl: string; isExternal: boolean; preset: string; selectedTests: string }) => {
    createReport.mutate({
      repoName: report.repoName,
      repoUrl: report.repoUrl,
      isExternal: report.isExternal,
      preset: report.preset,
      selectedTests: JSON.parse(report.selectedTests),
    });
  }, [createReport]);

  return (
    <>
      <ReportList
        reports={reports}
        filters={filters}
        onFiltersChange={setFilters}
        onNewReport={() => setDialogOpen(true)}
        onRedo={handleRedo}
        stalenessDays={stalenessDays}
        isLoading={isLoading}
      />
      <NewReportDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSubmit}
        defaultPreset={defaultPreset}
        defaultRepoName={searchParams.get("newReport") ?? undefined}
      />
      {inProgressIds.map((id: string) => (
        <ReportStatusPoller
          key={id}
          reportId={id}
          repoName={reports.find((r: { id: string }) => r.id === id)?.repoName || ""}
          onComplete={handleReportComplete}
        />
      ))}
    </>
  );
}
