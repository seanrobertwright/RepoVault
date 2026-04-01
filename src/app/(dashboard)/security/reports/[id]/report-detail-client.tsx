"use client";

import { useSecurityReport, useCreateReport } from "@/hooks/use-security-reports";
import { ReportDetail } from "@/components/security/report-detail";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

interface Props {
  reportId: string;
}

export function ReportDetailClient({ reportId }: Props) {
  const { data: report, isLoading, error } = useSecurityReport(reportId);
  const createReport = useCreateReport();
  const router = useRouter();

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

  if (error || !report) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        Report not found or failed to load.
      </div>
    );
  }

  return <ReportDetail report={report} onRerun={handleRerun} />;
}
