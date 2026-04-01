"use client";
import { useEffect, useRef } from "react";
import { useReportStatus } from "@/hooks/use-security-reports";

interface Props {
  reportId: string;
  repoName: string;
  onComplete: (id: string, repoName: string, success: boolean) => void;
}

export function ReportStatusPoller({ reportId, repoName, onComplete }: Props) {
  const { data } = useReportStatus(reportId, true);
  const notified = useRef(false);

  useEffect(() => {
    if (!data || notified.current) return;
    if (data.status === "completed") {
      notified.current = true;
      onComplete(reportId, repoName, true);
    } else if (data.status === "failed") {
      notified.current = true;
      onComplete(reportId, repoName, false);
    }
  }, [data, reportId, repoName, onComplete]);

  return null;
}
