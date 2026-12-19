"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ErrorBody,
  Finding,
  FindingReview,
  FindingReviewed,
  NewScan,
  Report,
  ReportProgress,
  ReportSummary,
  ScanStarted,
  SignedOff,
  SignOff,
  Success,
} from "@/generated/api-types";
import type { FindingStatus, ReportReview } from "@/lib/security/types";

interface ReportFilters {
  search?: string;
  status?: string;
  age?: string;
  sort?: string;
}

function hasRunningScan(reports: Array<{ status: string }> | undefined): boolean {
  return (reports ?? []).some(({ status }) => status === "pending" || status === "running");
}

export function useSecurityReports(filters?: ReportFilters) {
  const params = new URLSearchParams();
  if (filters?.search) params.set("search", filters.search);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.age) params.set("age", filters.age);
  if (filters?.sort) params.set("sort", filters.sort);
  const qs = params.toString();

  return useQuery({
    queryKey: ["security-reports", filters],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch reports");
      return (await res.json()) as ReportSummary[];
    },
    // Poll while a scan is running.
    staleTime: (query) => (hasRunningScan(query.state.data) ? 0 : 10_000),
    refetchInterval: (query) => (hasRunningScan(query.state.data) ? 5_000 : false),
  });
}

export function useSecurityReport(id: string) {
  return useQuery({
    queryKey: ["security-report", id],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports/${id}`);
      if (!res.ok) throw new Error("Failed to fetch report");
      return (await res.json()) as Report;
    },
    enabled: !!id,
  });
}

export function useReportStatus(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["security-report-status", id],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports/${id}/status`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return (await res.json()) as ReportProgress;
    },
    enabled,
    refetchInterval: 3_000,
  });
}

export function useCreateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      repoName: string;
      repoUrl: string;
      isExternal: boolean;
      preset: string;
      selectedTests: string[];
    }) => {
      const res = await fetch("/api/security/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data satisfies NewScan),
      });
      if (!res.ok) {
        const err = (await res.json()) as ErrorBody;
        throw new Error(err.error || "Failed to create report");
      }
      return (await res.json()) as ScanStarted;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}

/** Scans the skills installed in the server's home folder. A 429 means two scans are running. */
export function useScanLocalSkills() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/security/scan-local-skills", { method: "POST" });
      if (!res.ok) throw new ScanNotStarted(res.status);
      return (await res.json()) as ScanStarted;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}

/** The server didn't start the scan, and answered with this status. */
export class ScanNotStarted extends Error {
  constructor(readonly status: number) {
    super(`The server answered ${status}`);
  }
}

export function useDeleteReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/security/reports/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete report");
      return (await res.json()) as Success;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}

/** Sends a review change, and throws what the server says is wrong with it. */
async function sendReview<T>(url: string, method: string, body: object): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const answer = await res.json().catch(() => null);
    throw new Error(answer?.error || `The server answered ${res.status}`);
  }
  return res.json();
}

/**
 * Puts a saved change into the report that the page shows. Then it loads the report again,
 * because the answers to two changes can arrive in the wrong order.
 */
function useShowReviewChange(reportId: string) {
  const queryClient = useQueryClient();
  return (change: (report: ReportReview) => Partial<ReportReview>) => {
    const queryKey = ["security-report", reportId];
    queryClient.setQueryData<ReportReview>(queryKey, (report) => report && { ...report, ...change(report) });
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({ queryKey: ["security-reports"] });
  };
}

export function useReviewFinding(reportId: string) {
  const showChange = useShowReviewChange(reportId);
  return useMutation({
    mutationFn: ({ index, status, reviewNote }: { index: number; status: FindingStatus; reviewNote: string }) =>
      sendReview<FindingReviewed>(
        `/api/security/reports/${reportId}/findings/${index}`,
        "PATCH",
        { status, reviewNote } satisfies FindingReview,
      ),
    onSuccess: ({ finding, reviewedScore, reviewedGrade }, { index }) =>
      showChange((report) => ({
        findings: JSON.stringify(
          (JSON.parse(report.findings ?? "[]") as Finding[]).map((old, at) => (at === index ? finding : old)),
        ),
        reviewedScore,
        reviewedGrade,
      })),
  });
}

export function useSignOffReport(reportId: string) {
  const showChange = useShowReviewChange(reportId);
  return useMutation({
    mutationFn: (notes: string) =>
      sendReview<SignedOff>(`/api/security/reports/${reportId}/sign-off`, "POST", { notes } satisfies SignOff),
    onSuccess: (signOff) => showChange(() => signOff),
  });
}
