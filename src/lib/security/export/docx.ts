import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  WidthType,
  BorderStyle,
  AlignmentType,
} from "docx";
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

const SEVERITY_COLORS: Record<string, string> = {
  critical: "DC2626",
  high: "EA580C",
  medium: "CA8A04",
  low: "2563EB",
  info: "6B7280",
};

export async function exportDocx(report: ReportData): Promise<Buffer> {
  const date = new Date(report.createdAt).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });
  const findings: Finding[] = report.findings ? JSON.parse(report.findings) : [];
  const counts: SeverityCounts = report.severityCounts
    ? JSON.parse(report.severityCounts)
    : { critical: 0, high: 0, medium: 0, low: 0, info: 0 };

  const children: Paragraph[] = [];

  // Title
  children.push(new Paragraph({
    text: `Security Report: ${report.repoName}`,
    heading: HeadingLevel.TITLE,
  }));

  // Summary
  children.push(new Paragraph({
    children: [
      new TextRun({ text: "Date: ", bold: true }),
      new TextRun(date),
    ],
  }));
  children.push(new Paragraph({
    children: [
      new TextRun({ text: "Scanner Score: ", bold: true }),
      new TextRun(`${report.score ?? "N/A"} / 100`),
    ],
  }));
  if (report.reviewedScore != null && report.reviewedScore !== report.score) {
    children.push(new Paragraph({
      children: [
        new TextRun({ text: "Reviewed Score: ", bold: true }),
        new TextRun(`${report.reviewedScore} / 100 (${(report.reviewedGrade || "").toUpperCase()})`),
      ],
    }));
  }
  children.push(new Paragraph({
    children: [
      new TextRun({ text: "Grade: ", bold: true }),
      new TextRun((report.grade || "N/A").toUpperCase()),
    ],
  }));
  children.push(new Paragraph({
    children: [
      new TextRun({ text: "Recommendation: ", bold: true }),
      new TextRun((report.recommendation || "N/A").toUpperCase()),
    ],
  }));
  if (report.recommendationReason) {
    children.push(new Paragraph({
      children: [
        new TextRun({ text: "Reason: ", bold: true }),
        new TextRun(report.recommendationReason),
      ],
    }));
  }
  if (report.reviewedAt) {
    const reviewDate = new Date(report.reviewedAt).toLocaleDateString("en-US", {
      year: "numeric", month: "long", day: "numeric",
    });
    children.push(new Paragraph({
      children: [
        new TextRun({ text: "Reviewed: ", bold: true }),
        new TextRun(reviewDate),
      ],
    }));
    if (report.reviewNotes) {
      children.push(new Paragraph({
        children: [
          new TextRun({ text: "Review Notes: ", bold: true }),
          new TextRun(report.reviewNotes),
        ],
      }));
    }
  }
  children.push(new Paragraph({
    children: [
      new TextRun({ text: "Tests Passed: ", bold: true }),
      new TextRun(`${report.testsPassed ?? 0}`),
      new TextRun({ text: "  |  Tests Failed: ", bold: true }),
      new TextRun(`${report.testsFailed ?? 0}`),
    ],
  }));

  children.push(new Paragraph({ text: "" }));

  // Severity Summary heading
  children.push(new Paragraph({
    text: "Severity Summary",
    heading: HeadingLevel.HEADING_1,
  }));

  // Severity table - build rows with sections array
  const sections: { children: (Paragraph | Table)[] }[] = [];

  const severityTableRows = [
    createTableRow("Severity", "Count", true),
    ...["critical", "high", "medium", "low", "info"].map((sev) =>
      createTableRow(
        sev.charAt(0).toUpperCase() + sev.slice(1),
        String(counts[sev as keyof SeverityCounts])
      )
    ),
  ];

  const severityTable = new Table({
    width: { size: 50, type: WidthType.PERCENTAGE },
    rows: severityTableRows,
  });

  // Findings
  children.push(new Paragraph({
    text: "Findings",
    heading: HeadingLevel.HEADING_1,
  }));

  const grouped = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = f.testName || f.testId;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(f);
  }

  const findingParagraphs: Paragraph[] = [];
  for (const [testName, testFindings] of grouped) {
    findingParagraphs.push(new Paragraph({
      text: testName,
      heading: HeadingLevel.HEADING_2,
    }));

    for (const f of testFindings) {
      const isDismissed = f.status === "dismissed";
      findingParagraphs.push(new Paragraph({
        children: [
          new TextRun({
            text: `[${f.severity.toUpperCase()}]${isDismissed ? " [DISMISSED]" : ""} `,
            bold: true,
            color: SEVERITY_COLORS[f.severity] || "000000",
            strike: isDismissed,
          }),
          new TextRun({ text: f.message, strike: isDismissed }),
        ],
      }));
      if (isDismissed && f.reviewNote) {
        findingParagraphs.push(new Paragraph({
          children: [
            new TextRun({ text: "Review note: ", bold: true, italics: true, size: 18, color: "6B7280" }),
            new TextRun({ text: `${f.reviewNote}${f.dismissedFrom === "auto" ? " (auto-dismissed from previous scan)" : ""}`, italics: true, size: 18, color: "6B7280" }),
          ],
          indent: { left: 360 },
        }));
      }
      if (f.file) {
        findingParagraphs.push(new Paragraph({
          children: [
            new TextRun({ text: "File: ", bold: true, size: 18 }),
            new TextRun({ text: `${f.file}${f.line ? ` (line ${f.line})` : ""}`, size: 18 }),
          ],
          indent: { left: 360 },
        }));
      }
      if (f.codeSnippet) {
        findingParagraphs.push(new Paragraph({
          children: [new TextRun({ text: f.codeSnippet, font: "Courier New", size: 16 })],
          indent: { left: 360 },
        }));
      }
      if (f.remediation) {
        findingParagraphs.push(new Paragraph({
          children: [
            new TextRun({ text: "Remediation: ", bold: true, color: "059669", size: 18 }),
            new TextRun({ text: f.remediation, size: 18 }),
          ],
          indent: { left: 360 },
        }));
      }
    }
  }

  if (findings.length === 0) {
    findingParagraphs.push(new Paragraph({ text: "No findings detected." }));
  }

  // Footer
  findingParagraphs.push(new Paragraph({ text: "" }));
  findingParagraphs.push(new Paragraph({
    children: [new TextRun({ text: "Generated by RepoVault Security Scanner", italics: true, color: "9CA3AF" })],
    alignment: AlignmentType.CENTER,
  }));

  const doc = new Document({
    sections: [{
      children: [...children, severityTable, ...findingParagraphs],
    }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

function createTableRow(col1: string, col2: string, isHeader = false): TableRow {
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 1,
    color: "CCCCCC",
  };
  return new TableRow({
    children: [
      new TableCell({
        children: [new Paragraph({
          children: [new TextRun({ text: col1, bold: isHeader })],
        })],
        width: { size: 50, type: WidthType.PERCENTAGE },
        borders: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle },
      }),
      new TableCell({
        children: [new Paragraph({
          children: [new TextRun({ text: col2, bold: isHeader })],
        })],
        width: { size: 50, type: WidthType.PERCENTAGE },
        borders: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle },
      }),
    ],
  });
}
