"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  XCircle,
  Shield,
  Trash2,
  ClipboardCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { FindingItem } from "@/components/security/finding-item";
import type { Finding, SeverityCounts, ScanTestId } from "@/lib/security/types";
import { SCAN_TESTS } from "@/lib/security/types";

// --- Types ---

type Severity = "critical" | "high" | "medium" | "low" | "info";

interface ReportDetailProps {
  report: {
    id: string;
    repoName: string;
    repoUrl: string;
    isExternal: boolean;
    preset: string;
    status: string;
    score: number | null;
    grade: string | null;
    recommendation: string | null;
    recommendationReason: string | null;
    topConcern: string | null;
    severityCounts: string | null;
    testsPassed: number | null;
    testsFailed: number | null;
    totalTests: number;
    completedTests: number;
    duration: number | null;
    commitSha: string | null;
    findings: string | null;
    reviewedScore: number | null;
    reviewedGrade: string | null;
    reviewedAt: string | null;
    reviewNotes: string | null;
    createdAt: string;
  };
  onRerun: () => void;
  onDelete?: () => void;
}

// --- Helpers ---

const severityOrder: Severity[] = ["critical", "high", "medium", "low", "info"];

const severityTagColors: Record<Severity, string> = {
  critical: "bg-red-600 text-white border-red-600",
  high: "bg-orange-500 text-white border-orange-500",
  medium: "bg-yellow-500 text-black border-yellow-500",
  low: "bg-green-600 text-white border-green-600",
  info: "bg-blue-500 text-white border-blue-500",
};

const gradeColors: Record<string, string> = {
  critical: "text-red-500",
  warning: "text-yellow-500",
  healthy: "text-green-500",
};

const recommendationBadgeColors: Record<string, string> = {
  reject: "bg-red-600 text-white border-red-600",
  review: "bg-yellow-500 text-black border-yellow-500",
  approve: "bg-green-600 text-white border-green-600",
};

function formatDuration(ms: number | null): string {
  if (ms == null) return "--";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function downloadExport(reportId: string, format: string, repoName: string) {
  const res = await fetch(`/api/security/reports/${reportId}/export?format=${format}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${repoName.replace("/", "-")}-security-report.${format === "md" ? "md" : format}`;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Component ---

export function ReportDetail({ report, onRerun, onDelete }: ReportDetailProps) {
  const [activeSeverities, setActiveSeverities] = useState<Set<Severity>>(
    new Set(severityOrder)
  );
  const [expandedTests, setExpandedTests] = useState<Set<string>>(new Set());
  const [reviewedScore, setReviewedScore] = useState<number | null>(report.reviewedScore);
  const [reviewedGrade, setReviewedGrade] = useState<string | null>(report.reviewedGrade);
  const [signedOff, setSignedOff] = useState<string | null>(report.reviewedAt);
  const [signOffNotes, setSignOffNotes] = useState(report.reviewNotes || "");
  const [showSignOff, setShowSignOff] = useState(false);
  const [signingOff, setSigningOff] = useState(false);

  const [findings, setFindings] = useState<Finding[]>(() => {
    if (!report.findings) return [];
    try {
      return JSON.parse(report.findings);
    } catch {
      return [];
    }
  });

  const dismissedCount = useMemo(
    () => findings.filter((f) => f.status === "dismissed").length,
    [findings]
  );

  function handleReviewUpdate(index: number, updatedFinding: Finding, newScore: number | null, newGrade: string | null) {
    setFindings((prev) => {
      const next = [...prev];
      next[index] = updatedFinding;
      return next;
    });
    setReviewedScore(newScore);
    setReviewedGrade(newGrade);
  }

  async function handleSignOff() {
    setSigningOff(true);
    try {
      const res = await fetch(`/api/security/reports/${report.id}/sign-off`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: signOffNotes.trim() || undefined }),
      });
      if (res.ok) {
        const data = await res.json();
        setSignedOff(data.reviewedAt);
        setShowSignOff(false);
      }
    } catch {
      // Silently fail
    }
    setSigningOff(false);
  }

  const severityCounts: SeverityCounts = useMemo(() => {
    if (!report.severityCounts) return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    try {
      return JSON.parse(report.severityCounts);
    } catch {
      return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    }
  }, [report.severityCounts]);

  // Group findings by testId
  const findingsByTest = useMemo(() => {
    const groups: Record<string, Finding[]> = {};
    for (const f of findings) {
      if (!groups[f.testId]) groups[f.testId] = [];
      groups[f.testId].push(f);
    }
    return groups;
  }, [findings]);

  // Determine which tests have findings and which passed
  const testSummaries = useMemo(() => {
    // All tests that have findings
    const testIds = new Set<string>(Object.keys(findingsByTest));
    // Also include tests from SCAN_TESTS that might have passed
    const allTestIds = SCAN_TESTS.map((t) => t.id);
    return allTestIds.map((id) => {
      const test = SCAN_TESTS.find((t) => t.id === id)!;
      const testFindings = findingsByTest[id] || [];
      const hasError = testFindings.some((f) => f.message.startsWith("Scanner error:") || f.message.startsWith("GitHub API scanner error:") || f.message.startsWith("Scan skipped"));
      const hasFailed = testFindings.some((f) => f.severity !== "info");
      const severityBadges: Partial<Record<Severity, number>> = {};
      for (const f of testFindings) {
        severityBadges[f.severity] = (severityBadges[f.severity] || 0) + 1;
      }
      return { test, findings: testFindings, hasFailed, hasError, severityBadges };
    }).filter((s) => s.findings.length > 0 || true); // Include all tests
  }, [findingsByTest]);

  const toggleSeverity = (severity: Severity) => {
    setActiveSeverities((prev) => {
      const next = new Set(prev);
      if (next.has(severity)) {
        next.delete(severity);
      } else {
        next.add(severity);
      }
      return next;
    });
  };

  const toggleTest = (testId: string) => {
    setExpandedTests((prev) => {
      const next = new Set(prev);
      if (next.has(testId)) {
        next.delete(testId);
      } else {
        next.add(testId);
      }
      return next;
    });
  };

  const totalTests = (report.testsPassed ?? 0) + (report.testsFailed ?? 0);
  const passPercent = totalTests > 0 ? ((report.testsPassed ?? 0) / totalTests) * 100 : 0;

  return (
    <div className="space-y-6 min-w-0 overflow-hidden">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <Link
            href="/security"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to reports
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onRerun}>
              <RefreshCw className="h-4 w-4 mr-1.5" />
              Re-run
            </Button>
            {onDelete && (
              <Button variant="outline" size="sm" onClick={onDelete} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                <Trash2 className="h-4 w-4 mr-1.5" />
                Delete
              </Button>
            )}
            <Dropdown
              align="right"
              items={[
                { label: "PDF", onSelect: () => downloadExport(report.id, "pdf", report.repoName) },
                { label: "DOCX", onSelect: () => downloadExport(report.id, "docx", report.repoName) },
                { label: "Markdown", onSelect: () => downloadExport(report.id, "md", report.repoName) },
              ]}
            >
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4 mr-1.5" />
                Export
              </Button>
            </Dropdown>
          </div>
        </div>

        {/* Repo name + metadata */}
        <div className="flex items-center gap-3">
          <Shield className={`h-6 w-6 ${report.grade ? gradeColors[report.grade] || "text-muted-foreground" : "text-muted-foreground"}`} />
          <div>
            <h1 className="text-xl font-semibold">{report.repoName}</h1>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
              <span className="capitalize">{report.preset} scan</span>
              <span>{formatDate(report.createdAt)}</span>
              <span>{formatDuration(report.duration)}</span>
              {report.commitSha && (
                <span className="font-mono">{report.commitSha.slice(0, 7)}</span>
              )}
            </div>
          </div>
          {/* Score display */}
          {report.score != null && (
            <div className="ml-auto text-right">
              <div className={`text-4xl font-bold ${reviewedGrade ? gradeColors[reviewedGrade] || gradeColors[report.grade!] : report.grade ? gradeColors[report.grade] : "text-foreground"}`}>
                {reviewedScore != null ? reviewedScore : report.score}
              </div>
              {reviewedScore != null && reviewedScore !== report.score && (
                <div className="text-xs text-muted-foreground mt-0.5">
                  Scanner: {report.score} | Reviewed: {reviewedScore}
                  {dismissedCount > 0 && ` (${dismissedCount} dismissed)`}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Executive Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Executive Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Severity count tiles */}
          <div className="grid grid-cols-5 gap-3">
            {severityOrder.map((sev) => (
              <div
                key={sev}
                className="rounded-lg border p-3 text-center"
              >
                <div className="text-2xl font-bold">{severityCounts[sev]}</div>
                <div className="text-xs text-muted-foreground capitalize">{sev}</div>
              </div>
            ))}
          </div>

          {/* Tests passed/failed progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Tests passed</span>
              <span>
                {report.testsPassed ?? 0} / {totalTests}
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-green-500 transition-all"
                style={{ width: `${passPercent}%` }}
              />
            </div>
          </div>

          {/* Recommendation */}
          {report.recommendation && (
            <div className="flex items-center gap-3">
              <Badge className={`${recommendationBadgeColors[report.recommendation] || ""} capitalize`}>
                {report.recommendation}
              </Badge>
              {report.recommendationReason && (
                <span className="text-sm text-muted-foreground">{report.recommendationReason}</span>
              )}
            </div>
          )}

          {/* Sign-off section */}
          {report.status === "completed" && (
            <div className="border-t pt-4 mt-2">
              {signedOff ? (
                <div className="flex items-center gap-2 text-sm">
                  <ClipboardCheck className="h-4 w-4 text-green-500" />
                  <span className="text-muted-foreground">
                    Reviewed on {new Date(signedOff).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                  {report.reviewNotes && (
                    <span className="text-muted-foreground italic ml-2">— {report.reviewNotes}</span>
                  )}
                </div>
              ) : showSignOff ? (
                <div className="space-y-2">
                  <textarea
                    value={signOffNotes}
                    onChange={(e) => setSignOffNotes(e.target.value)}
                    placeholder="Optional: add report-level notes before signing off..."
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm min-h-[60px] resize-y focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={handleSignOff} disabled={signingOff}>
                      <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />
                      {signingOff ? "Signing off..." : "Confirm Sign-Off"}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowSignOff(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setShowSignOff(true)}>
                  <ClipboardCheck className="h-4 w-4 mr-1.5" />
                  Sign Off on Report
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Severity Filter Bar */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground mr-1">Filter:</span>
        {severityOrder.map((sev) => {
          const isActive = activeSeverities.has(sev);
          return (
            <button
              key={sev}
              onClick={() => toggleSeverity(sev)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all capitalize ${
                isActive
                  ? severityTagColors[sev]
                  : "bg-muted text-muted-foreground border-transparent opacity-50"
              }`}
            >
              {sev}
            </button>
          );
        })}
      </div>

      {/* Expandable Test Categories */}
      <div className="space-y-2">
        {testSummaries.map(({ test, findings: testFindings, hasFailed, hasError, severityBadges }) => {
          const isExpanded = expandedTests.has(test.id);
          const filteredFindings = testFindings.filter((f) =>
            activeSeverities.has(f.severity)
          );

          return (
            <div key={test.id} className="border rounded-lg overflow-hidden">
              {/* Accordion header */}
              <button
                onClick={() => toggleTest(test.id)}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="text-base mr-1">{test.icon}</span>
                <span className="text-sm font-medium flex-1">{test.name}</span>

                {/* Severity badges */}
                <div className="flex items-center gap-1.5">
                  {severityOrder.map((sev) =>
                    severityBadges[sev] ? (
                      <Badge
                        key={sev}
                        className={`${severityTagColors[sev]} text-[10px] px-1.5 py-0`}
                      >
                        {severityBadges[sev]}
                      </Badge>
                    ) : null
                  )}
                </div>

                {/* PASS/FAIL/ERROR badge */}
                {hasError ? (
                  <Badge className="bg-orange-600 text-white border-orange-600 text-[10px]">
                    <XCircle className="h-3 w-3 mr-0.5" />
                    ERROR
                  </Badge>
                ) : hasFailed ? (
                  <Badge className="bg-red-600 text-white border-red-600 text-[10px]">
                    <XCircle className="h-3 w-3 mr-0.5" />
                    FAIL
                  </Badge>
                ) : (
                  <Badge className="bg-green-600 text-white border-green-600 text-[10px]">
                    <CheckCircle className="h-3 w-3 mr-0.5" />
                    PASS
                  </Badge>
                )}
              </button>

              {/* Accordion body */}
              {isExpanded && (
                <div className="px-4 pb-4 space-y-3 border-t pt-3 min-w-0 overflow-hidden">
                  {filteredFindings.length > 0 ? (
                    filteredFindings.map((finding) => {
                      const globalIndex = findings.indexOf(finding);
                      return (
                        <FindingItem
                          key={globalIndex}
                          finding={finding}
                          findingIndex={globalIndex}
                          reportId={report.id}
                          onReviewUpdate={handleReviewUpdate}
                        />
                      );
                    })
                  ) : (
                    <p className="text-sm text-muted-foreground py-2">
                      {testFindings.length > 0
                        ? "No findings match the active severity filters."
                        : "No findings -- this test passed."}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
