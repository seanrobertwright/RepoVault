"use client";

import { Search, Plus, Shield, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ReportCard } from "@/components/security/report-card";
import type { ReportSummary } from "@/components/security/report-card";

// ---------- Types ----------

interface Filters {
  search: string;
  status: string;
  age: string;
  sort: string;
}

export interface ReportListProps {
  reports: ReportSummary[];
  filters: Filters;
  onFiltersChange: (filters: Filters) => void;
  onNewReport: () => void;
  onRedo: (report: ReportSummary) => void;
  stalenessDays: number;
  isLoading: boolean;
}

// ---------- Component ----------

export function ReportList({
  reports,
  filters,
  onFiltersChange,
  onNewReport,
  onRedo,
  stalenessDays,
  isLoading,
}: ReportListProps) {
  const updateFilter = (key: keyof Filters, value: string) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Security Reports
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Scan repos for vulnerabilities, secrets, and compliance issues
          </p>
        </div>
        <Button onClick={onNewReport}>
          <Plus className="size-4" />
          New Report
        </Button>
      </div>

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            value={filters.search}
            onChange={(e) => updateFilter("search", e.target.value)}
            placeholder="Search reports..."
            className="pl-8"
          />
        </div>

        <Select
          value={filters.status || "all"}
          onValueChange={(v) => updateFilter("status", v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.age || "all"}
          onValueChange={(v) => updateFilter("age", v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Age" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any age</SelectItem>
            <SelectItem value="7d">Last 7 days</SelectItem>
            <SelectItem value="30d">Last 30 days</SelectItem>
            <SelectItem value="90d">Last 90 days</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.sort || "worst"}
          onValueChange={(v) => updateFilter("sort", v)}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Sort" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="worst">Worst first</SelectItem>
            <SelectItem value="best">Best first</SelectItem>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
            <SelectItem value="name">Name A-Z</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Loader2 className="size-8 text-muted-foreground animate-spin mb-4" />
          <p className="text-sm text-muted-foreground">Loading reports...</p>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && reports.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-card border border-border rounded-xl">
          <Shield className="size-16 text-muted-foreground/30 mb-4" />
          <h2 className="text-lg font-medium text-foreground mb-1">
            No security reports yet
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Run your first scan to analyze a repo for vulnerabilities.
          </p>
          <Button onClick={onNewReport}>
            <Plus className="size-4" />
            Run First Scan
          </Button>
        </div>
      )}

      {/* Report cards */}
      {!isLoading && reports.length > 0 && (
        <div className="flex flex-col gap-3">
          {reports.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              stalenessDays={stalenessDays}
              onRedo={onRedo}
            />
          ))}
        </div>
      )}
    </div>
  );
}
