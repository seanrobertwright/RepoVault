"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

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
      return res.json();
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
      return res.json();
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
      return res.json();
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
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create report");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}

export function useDeleteReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/security/reports/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete report");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}
