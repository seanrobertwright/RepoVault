import React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { Finding, SeverityCounts } from "../types";

interface ReportData {
  repoName: string;
  createdAt: string | Date;
  score: number | null;
  grade: string | null;
  recommendation: string | null;
  recommendationReason: string | null;
  severityCounts: string | null;
  testsPassed: number | null;
  testsFailed: number | null;
  findings: string | null;
  reviewedScore?: number | null;
  reviewedGrade?: string | null;
  reviewedAt?: string | Date | null;
  reviewNotes?: string | null;
}

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  title: { fontSize: 20, marginBottom: 10, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 14, marginBottom: 8, marginTop: 16, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", marginBottom: 4 },
  label: { width: 120, fontFamily: "Helvetica-Bold" },
  value: { flex: 1 },
  tableHeader: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#333", paddingBottom: 4, marginBottom: 4 },
  tableRow: { flexDirection: "row", paddingVertical: 2 },
  tableCell: { width: 100 },
  findingGroup: { marginTop: 12 },
  findingItem: { marginBottom: 6, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: "#ccc" },
  severityCritical: { borderLeftColor: "#dc2626" },
  severityHigh: { borderLeftColor: "#ea580c" },
  severityMedium: { borderLeftColor: "#ca8a04" },
  severityLow: { borderLeftColor: "#2563eb" },
  severityInfo: { borderLeftColor: "#6b7280" },
  code: { fontFamily: "Courier", fontSize: 8, backgroundColor: "#f3f4f6", padding: 4, marginTop: 2 },
  footer: { position: "absolute", bottom: 30, left: 40, right: 40, textAlign: "center", fontSize: 8, color: "#9ca3af" },
});

const SEVERITY_COLORS: Record<string, Style> = {
  critical: styles.severityCritical,
  high: styles.severityHigh,
  medium: styles.severityMedium,
  low: styles.severityLow,
  info: styles.severityInfo,
};

export async function exportPdf(report: ReportData): Promise<Buffer> {
  const date = new Date(report.createdAt).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });
  const findings: Finding[] = report.findings ? JSON.parse(report.findings) : [];
  const counts: SeverityCounts = report.severityCounts
    ? JSON.parse(report.severityCounts)
    : { critical: 0, high: 0, medium: 0, low: 0, info: 0 };

  // Group findings
  const grouped = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = f.testName || f.testId;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(f);
  }

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      // Title
      React.createElement(Text, { style: styles.title }, `Security Report: ${report.repoName}`),
      // Summary
      React.createElement(
        View,
        { style: styles.row },
        React.createElement(Text, { style: styles.label }, "Date:"),
        React.createElement(Text, { style: styles.value }, date)
      ),
      React.createElement(
        View,
        { style: styles.row },
        React.createElement(Text, { style: styles.label }, "Scanner Score:"),
        React.createElement(Text, { style: styles.value }, `${report.score ?? "N/A"} / 100`)
      ),
      ...(report.reviewedScore != null && report.reviewedScore !== report.score
        ? [
            React.createElement(
              View,
              { style: styles.row, key: "reviewed-score" },
              React.createElement(Text, { style: styles.label }, "Reviewed Score:"),
              React.createElement(Text, { style: styles.value }, `${report.reviewedScore} / 100 (${(report.reviewedGrade || "").toUpperCase()})`)
            ),
          ]
        : []),
      React.createElement(
        View,
        { style: styles.row },
        React.createElement(Text, { style: styles.label }, "Grade:"),
        React.createElement(Text, { style: styles.value }, (report.grade || "N/A").toUpperCase())
      ),
      React.createElement(
        View,
        { style: styles.row },
        React.createElement(Text, { style: styles.label }, "Recommendation:"),
        React.createElement(Text, { style: styles.value }, (report.recommendation || "N/A").toUpperCase())
      ),
      ...(report.reviewedAt
        ? [
            React.createElement(
              View,
              { style: styles.row, key: "reviewed-at" },
              React.createElement(Text, { style: styles.label }, "Reviewed:"),
              React.createElement(Text, { style: styles.value }, new Date(report.reviewedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }))
            ),
            ...(report.reviewNotes
              ? [
                  React.createElement(
                    View,
                    { style: styles.row, key: "review-notes" },
                    React.createElement(Text, { style: styles.label }, "Review Notes:"),
                    React.createElement(Text, { style: styles.value }, report.reviewNotes)
                  ),
                ]
              : []),
          ]
        : []),
      // Severity counts
      React.createElement(Text, { style: styles.subtitle }, "Severity Summary"),
      React.createElement(
        View,
        { style: styles.tableHeader },
        React.createElement(Text, { style: styles.tableCell }, "Severity"),
        React.createElement(Text, { style: styles.tableCell }, "Count")
      ),
      ...["critical", "high", "medium", "low", "info"].map((sev) =>
        React.createElement(
          View,
          { style: styles.tableRow, key: sev },
          React.createElement(Text, { style: styles.tableCell }, sev.charAt(0).toUpperCase() + sev.slice(1)),
          React.createElement(Text, { style: styles.tableCell }, String(counts[sev as keyof SeverityCounts]))
        )
      ),
      // Findings
      React.createElement(Text, { style: styles.subtitle }, "Findings"),
      ...Array.from(grouped.entries()).map(([testName, testFindings]) =>
        React.createElement(
          View,
          { style: styles.findingGroup, key: testName },
          React.createElement(Text, { style: { fontSize: 12, fontFamily: "Helvetica-Bold", marginBottom: 4 } }, testName),
          ...testFindings.map((f, i) =>
            React.createElement(
              View,
              { style: [styles.findingItem, SEVERITY_COLORS[f.severity] || {}, ...(f.status === "dismissed" ? [{ opacity: 0.5 }] : [])], key: `${testName}-${i}` },
              React.createElement(Text, null, `[${f.severity.toUpperCase()}]${f.status === "dismissed" ? " [DISMISSED]" : ""} ${f.message}`),
              f.status === "dismissed" && f.reviewNote ? React.createElement(Text, { style: { fontSize: 8, color: "#6b7280", fontStyle: "italic" } }, `Review note: ${f.reviewNote}${f.dismissedFrom === "auto" ? " (auto-dismissed from previous scan)" : ""}`) : null,
              f.file ? React.createElement(Text, { style: { fontSize: 8, color: "#6b7280" } }, `File: ${f.file}${f.line ? ` (line ${f.line})` : ""}`) : null,
              f.codeSnippet ? React.createElement(Text, { style: styles.code }, f.codeSnippet) : null,
              f.remediation ? React.createElement(Text, { style: { fontSize: 9, color: "#059669", marginTop: 2 } }, `Remediation: ${f.remediation}`) : null
            )
          )
        )
      ),
      // Footer
      React.createElement(Text, { style: styles.footer }, "Generated by RepoVault Security Scanner")
    )
  );

  return await renderToBuffer(doc);
}
