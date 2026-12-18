"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "@/shell/navigation";
import { useSecurityReports, useCreateReport, useDeleteReport } from "@/hooks/use-security-reports";
import { useToast } from "@/components/ui/toast";
import { ReportList } from "@/components/security/report-list";
import { NewReportDialog } from "@/components/security/new-report-dialog";
import { ReportStatusPoller } from "@/components/security/report-status-poller";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { SeverityCounts } from "@/lib/security/types";
import type { ReportSummary } from "@/components/security/report-card";
import type { UserSettings } from "@/generated/api-types";

export function SecurityReportsClient() {
  const [filters, setFilters] = useState({ search: "", status: "", age: "", sort: "worst" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogRepoName, setDialogRepoName] = useState<string>();
  const [deleteTarget, setDeleteTarget] = useState<ReportSummary | null>(null);
  const [stalenessDays, setStalenessDays] = useState(30);
  const [defaultPreset, setDefaultPreset] = useState("full");

  const searchParams = useSearchParams();
  const router = useRouter();

  const { data: rawReports, isLoading } = useSecurityReports(filters);
  const createReport = useCreateReport();
  const deleteReport = useDeleteReport();
  const { showToast } = useToast();

  // Open the dialog for the repo in ?newReport=repoName, then drop it from the URL.
  // The name is kept in state because the dialog still needs it after that.
  const newReport = searchParams.get("newReport");
  const [seenNewReport, setSeenNewReport] = useState<string | null>(null);
  if (newReport !== seenNewReport) {
    setSeenNewReport(newReport);
    if (newReport) {
      setDialogRepoName(newReport);
      setDialogOpen(true);
    }
  }
  useEffect(() => {
    if (newReport) router.replace("/security");
  }, [newReport, router]);

  // Parse severityCounts from JSON strings for each report
  const reports = (rawReports || []).map((r: Record<string, unknown>) => ({
    ...r,
    severityCounts: r.severityCounts ? JSON.parse(r.severityCounts as string) as SeverityCounts : null,
  }));

  // Load settings on mount
  useEffect(() => {
    fetch("/api/settings/sync").then(async (res) => {
      if (res.ok) {
        const data: UserSettings = await res.json();
        setStalenessDays(data.securityStalenessDays ?? 30);
        setDefaultPreset(data.securityDefaultPreset ?? "full");
      }
    }).catch(() => {});
  }, []);

  // Track in-progress report IDs for polling
  const inProgressIds = reports
    .filter((r: { status: string }) => r.status === "pending" || r.status === "running")
    .map((r: { id: string }) => r.id);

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

  const handleDelete = useCallback((report: ReportSummary) => {
    setDeleteTarget(report);
  }, []);

  const confirmDelete = useCallback(() => {
    if (!deleteTarget) return;
    deleteReport.mutate(deleteTarget.id, {
      onSuccess: () => {
        showToast({ type: "success", message: `Deleted report for ${deleteTarget.repoName}` });
        setDeleteTarget(null);
      },
      onError: () => {
        showToast({ type: "error", message: `Failed to delete report for ${deleteTarget.repoName}` });
        setDeleteTarget(null);
      },
    });
  }, [deleteTarget, deleteReport, showToast]);

  const handleRedo = useCallback((report: { repoName: string; repoUrl: string; isExternal: boolean; preset: string; selectedTests: string }) => {
    createReport.mutate({
      repoName: report.repoName,
      repoUrl: report.repoUrl,
      isExternal: report.isExternal,
      preset: report.preset,
      selectedTests: JSON.parse(report.selectedTests),
    });
  }, [createReport]);

  const handleScanLocalSkills = useCallback(async () => {
    try {
      const res = await fetch("/api/security/scan-local-skills", { method: "POST" });
      if (res.ok) {
        showToast({ type: "success", message: "Local skills scan started" });
      } else if (res.status === 429) {
        showToast({ type: "error", message: "Max concurrent scans reached. Wait for a scan to finish." });
      } else {
        showToast({ type: "error", message: "Failed to start local skills scan" });
      }
    } catch {
      showToast({ type: "error", message: "Failed to start local skills scan" });
    }
  }, [showToast]);

  return (
    <div className="flex flex-col gap-6 p-6">
      <ReportList
        reports={reports}
        filters={filters}
        onFiltersChange={setFilters}
        onNewReport={() => {
          setDialogRepoName(undefined);
          setDialogOpen(true);
        }}
        onScanLocalSkills={handleScanLocalSkills}
        onRedo={handleRedo}
        onDelete={handleDelete}
        stalenessDays={stalenessDays}
        isLoading={isLoading}
      />
      <NewReportDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSubmit}
        defaultPreset={defaultPreset}
        defaultRepoName={dialogRepoName}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
        title="Delete Security Report"
        description={`This will permanently delete the security report for "${deleteTarget?.repoName}". This action cannot be undone.`}
        confirmLabel="Delete Report"
        cancelLabel="Cancel"
        confirmLoading={deleteReport.isPending}
        confirmLoadingLabel="Deleting..."
        variant="red"
      />
      {inProgressIds.map((id: string) => (
        <ReportStatusPoller
          key={id}
          reportId={id}
          repoName={reports.find((r: { id: string }) => r.id === id)?.repoName || ""}
          onComplete={handleReportComplete}
        />
      ))}
    </div>
  );
}
