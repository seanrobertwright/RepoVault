"use client";
import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useReportStatus } from "@/hooks/use-security-reports";

interface Props {
  reportId: string;
  repoName: string;
  onComplete: (id: string, repoName: string, success: boolean) => void;
}

export function ReportStatusPoller({ reportId, repoName, onComplete }: Props) {
  const { data } = useReportStatus(reportId, true);
  const notified = useRef(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!data || notified.current) return;
    if (data.status === "completed") {
      notified.current = true;
      // Refetch the full reports list BEFORE showing the toast
      // so the UI is up-to-date when the user sees the notification
      queryClient.invalidateQueries({ queryKey: ["security-reports"] }).then(() => {
        onComplete(reportId, repoName, true);
      });
    } else if (data.status === "failed") {
      notified.current = true;
      queryClient.invalidateQueries({ queryKey: ["security-reports"] }).then(() => {
        onComplete(reportId, repoName, false);
      });
    }
  }, [data, reportId, repoName, onComplete, queryClient]);

  return null;
}
