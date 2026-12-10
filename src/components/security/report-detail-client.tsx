"use client";

import { useState } from "react";
import { useSecurityReport, useCreateReport, useDeleteReport } from "@/hooks/use-security-reports";
import { ReportDetail } from "@/components/security/report-detail";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useRouter } from "@/shell/navigation";
import { Loader2 } from "lucide-react";

interface Props {
  reportId: string;
}

export function ReportDetailClient({ reportId }: Props) {
  const { data: report, isLoading } = useSecurityReport(reportId);
  const createReport = useCreateReport();
  const deleteReportMutation = useDeleteReport();
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDelete = () => {
    if (!report) return;
    deleteReportMutation.mutate(report.id, {
      onSuccess: () => router.push("/security"),
    });
  };

  const handleRerun = () => {
    if (!report) return;
    createReport.mutate({
      repoName: report.repoName,
      repoUrl: report.repoUrl,
      isExternal: report.isExternal,
      preset: report.preset,
      selectedTests: JSON.parse(report.selectedTests),
    });
    router.push("/security");
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // A report that is already shown stays when loading it again fails.
  if (!report) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        Report not found or failed to load.
      </div>
    );
  }

  return (
    <>
      <ReportDetail report={report} onRerun={handleRerun} onDelete={() => setDeleteOpen(true)} />
      <ConfirmDialog
        open={deleteOpen}
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
        title="Delete Security Report"
        description={`This will permanently delete the security report for "${report.repoName}". This action cannot be undone.`}
        confirmLabel="Delete Report"
        cancelLabel="Cancel"
        confirmLoading={deleteReportMutation.isPending}
        confirmLoadingLabel="Deleting..."
        variant="red"
      />
    </>
  );
}
