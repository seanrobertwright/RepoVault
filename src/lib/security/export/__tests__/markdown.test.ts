// @vitest-environment node
import { describe, it, expect } from "vitest";
import { exportMarkdown } from "../markdown";

const mockReport = {
  repoName: "test/repo",
  createdAt: "2026-03-15T12:00:00Z",
  score: 72,
  grade: "warning",
  recommendation: "review",
  recommendationReason: "Security concerns detected — manual review recommended",
  severityCounts: JSON.stringify({ critical: 0, high: 2, medium: 3, low: 1, info: 0 }),
  testsPassed: 4,
  testsFailed: 2,
  findings: JSON.stringify([
    {
      testId: "secrets",
      testName: "Secrets Detection",
      severity: "high",
      message: "AWS access key found in config.js",
      file: "src/config.js",
      line: 42,
      codeSnippet: 'const key = "AKIA..."',
      remediation: "Move secrets to environment variables",
    },
    {
      testId: "secrets",
      testName: "Secrets Detection",
      severity: "high",
      message: "Private key file detected",
      file: "keys/id_rsa",
    },
    {
      testId: "license",
      testName: "License Compliance",
      severity: "medium",
      message: "No LICENSE file found",
      remediation: "Add a LICENSE file to the repository root",
    },
  ]),
};

describe("exportMarkdown", () => {
  it("produces markdown with executive summary", () => {
    const md = exportMarkdown(mockReport);
    expect(md).toContain("# Security Report: test/repo");
    expect(md).toContain("**Scanner Score:** 72 / 100");
    expect(md).toContain("**Grade:** WARNING");
    expect(md).toContain("**Recommendation:** REVIEW");
  });

  it("includes severity counts table", () => {
    const md = exportMarkdown(mockReport);
    expect(md).toContain("| Severity | Count |");
    expect(md).toContain("| 🟠 High | 2 |");
    expect(md).toContain("| 🟡 Medium | 3 |");
  });

  it("groups findings by test", () => {
    const md = exportMarkdown(mockReport);
    expect(md).toContain("### Secrets Detection");
    expect(md).toContain("### License Compliance");
  });

  it("includes remediation text", () => {
    const md = exportMarkdown(mockReport);
    expect(md).toContain("**Remediation:** Move secrets to environment variables");
  });

  it("includes file and code snippet", () => {
    const md = exportMarkdown(mockReport);
    expect(md).toContain("`src/config.js`");
    expect(md).toContain('AKIA...');
  });
});
