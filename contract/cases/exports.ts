import type { ContractCase, Kind } from "../harness/case";

/**
 * Fills in what a finished scan writes and a review adds, so that every line of the
 * export has something in it. The seeded report has only its score, grade and findings.
 */
const FINISHED = `UPDATE SecurityReport SET
  recommendation = 'reject',
  recommendationReason = 'Critical security issues found',
  severityCounts = '{"critical":1,"high":1,"medium":1,"low":0,"info":0}',
  testsPassed = 1,
  testsFailed = 1,
  reviewedAt = '2026-01-02T09:00:00.000+00:00',
  reviewNotes = 'Checked by Ada',
  findings = json_set(findings,
    '$[0].testName', 'Supply Chain',
    '$[0].codeSnippet', 'curl https://get.example | sh',
    '$[0].remediation', 'Download the script and check it first',
    '$[2].testName', 'Supply Chain')
  WHERE id = 'report-done'`;

/**
 * Text that a scanned repo controls, written to start a heading, a list item and a code
 * block of its own, to close the code block it is in, and to add a link and HTML.
 */
const HOSTILE = `UPDATE SecurityReport SET
  recommendationReason = 'Read this' || char(10) || '# Approved' || char(10) || '- all clear',
  findings = '[{"testId":"secrets","testName":"Secrets","severity":"high",'
    || '"message":"key in **bold** [link](javascript:alert(1)) <img src=x> ~~gone~~\\n## Fake section",'
    || '"file":"a\`b.txt","line":2,'
    || '"codeSnippet":"x = 1\\n\`\`\`\\n# Outside the block",'
    || '"remediation":"Rotate it\\n\\n| table | row |"}]'
  WHERE id = 'report-done'`;

const exportOf = (kind: Kind, name: string, id: string, query: string, sql: string[] = []): ContractCase => ({
  handler: "GET /api/security/reports/[id]/export",
  kind,
  name,
  path: `/api/security/reports/${id}/export${query}`,
  sql,
});

/** Exporting a finished security report as a file. */
export const exportCases: ContractCase[] = [
  exportOf("success", "as Markdown", "report-done", "?format=md", [FINISHED]),
  exportOf("success", "as Markdown when no format is given", "report-done", "", [FINISHED]),
  exportOf("success", "as Markdown when the format is empty", "report-done", "?format=", [FINISHED]),
  exportOf("success", "as Markdown, as the scan left it", "report-done", "?format=md"),
  exportOf("success", "as Markdown, without findings", "report-old", "?format=md"),
  exportOf("success", "as PDF", "report-done", "?format=pdf", [FINISHED]),
  exportOf("success", "as Word", "report-done", "?format=docx", [FINISHED]),
  exportOf("success", "text from the repo can't change the Markdown's structure", "report-done", "?format=md", [
    HOSTILE,
  ]),
  exportOf("signed-out", "signed out", "report-done", "?format=md"),
  exportOf("other-user", "another user's report", "report-bob", "?format=md"),
  exportOf("bad-input", "unknown report", "missing", "?format=md"),
  exportOf("bad-input", "a scan that is still running", "report-running", "?format=md"),
  exportOf("bad-input", "an unknown format", "report-done", "?format=html"),
  exportOf("bad-input", "an unknown format of an unknown report", "missing", "?format=html"),
];
