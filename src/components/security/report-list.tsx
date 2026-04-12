"use client";

import { Search, Plus, Shield, Loader2, Puzzle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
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
  onScanLocalSkills?: () => void;
  onRedo: (report: ReportSummary) => void;
  onDelete: (report: ReportSummary) => void;
  stalenessDays: number;
  isLoading: boolean;
}

// ---------- Component ----------

export function ReportList({
  reports,
  filters,
  onFiltersChange,
  onNewReport,
  onScanLocalSkills,
  onRedo,
  onDelete,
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
        <div className="flex items-center gap-2">
          {onScanLocalSkills && (
            <Button variant="outline" onClick={onScanLocalSkills}>
              <Puzzle className="size-4" />
              Scan Local Skills
            </Button>
          )}
          <Button onClick={onNewReport}>
            <Plus className="size-4" />
            New Report
          </Button>
        </div>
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

        <DropdownSelect
          value={filters.status || "all"}
          onChange={(v) => updateFilter("status", v === "all" ? "" : v)}
          placeholder="Status"
          options={[
            { value: "all", label: "All statuses" },
            { value: "completed", label: "Completed" },
            { value: "running", label: "Running" },
            { value: "pending", label: "Pending" },
            { value: "failed", label: "Failed" },
          ]}
        />

        <DropdownSelect
          value={filters.age || "all"}
          onChange={(v) => updateFilter("age", v === "all" ? "" : v)}
          placeholder="Age"
          options={[
            { value: "all", label: "Any age" },
            { value: "7d", label: "Last 7 days" },
            { value: "30d", label: "Last 30 days" },
            { value: "90d", label: "Last 90 days" },
          ]}
        />

        <DropdownSelect
          value={filters.sort || "worst"}
          onChange={(v) => updateFilter("sort", v)}
          placeholder="Sort"
          options={[
            { value: "worst", label: "Worst first" },
            { value: "best", label: "Best first" },
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "name", label: "Name A-Z" },
          ]}
        />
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
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
