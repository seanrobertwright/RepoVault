import { relative } from "path";
import { createFinding, walkFiles, readTextFile, getLineNumber, getCodeSnippet } from "./base";
import type { Finding } from "../types";

const TEST_ID = "custom-rules";
const TEST_NAME = "Custom Rules";

const XSS_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\.innerHTML\s*=/g, label: "innerHTML assignment — potential XSS" },
  { pattern: /dangerouslySetInnerHTML/g, label: "dangerouslySetInnerHTML usage — potential XSS" },
  { pattern: /document\.write\s*\(/g, label: "document.write() — potential XSS" },
];

const SQL_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /["']SELECT\s.*FROM\s.*["']\s*\+/gi, label: "SQL string concatenation — potential injection" },
  { pattern: /["']INSERT\s+INTO\s.*["']\s*\+/gi, label: "SQL string concatenation — potential injection" },
  { pattern: /["']UPDATE\s.*SET\s.*["']\s*\+/gi, label: "SQL string concatenation — potential injection" },
  { pattern: /["']DELETE\s+FROM\s.*["']\s*\+/gi, label: "SQL string concatenation — potential injection" },
];

// Matches http:// URLs but NOT localhost, 127.0.0.1, or 0.0.0.0
const HTTP_PATTERN = /["']http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[^"'\s]+["']/g;

export async function scanCustomRules(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const files = await walkFiles(repoDir);

  for (const filePath of files) {
    const relPath = relative(repoDir, filePath);
    const content = await readTextFile(filePath);
    if (!content) continue;

    // XSS patterns
    for (const { pattern, label } of XSS_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const line = getLineNumber(content, match.index);
        findings.push(createFinding(TEST_ID, TEST_NAME, "high", `${label} in ${relPath}`, {
          file: relPath, line,
          codeSnippet: getCodeSnippet(content, line),
          remediation: "Sanitize user input before inserting into the DOM. Use textContent or a sanitization library.",
        }));
      }
    }

    // SQL injection patterns
    for (const { pattern, label } of SQL_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const line = getLineNumber(content, match.index);
        findings.push(createFinding(TEST_ID, TEST_NAME, "high", `${label} in ${relPath}`, {
          file: relPath, line,
          codeSnippet: getCodeSnippet(content, line),
          remediation: "Use parameterized queries or an ORM instead of string concatenation for SQL.",
        }));
      }
    }

    // Hardcoded HTTP URLs
    HTTP_PATTERN.lastIndex = 0;
    let httpMatch;
    while ((httpMatch = HTTP_PATTERN.exec(content)) !== null) {
      const line = getLineNumber(content, httpMatch.index);
      findings.push(createFinding(TEST_ID, TEST_NAME, "low", `Hardcoded http:// URL in ${relPath}: ${httpMatch[0]}`, {
        file: relPath, line,
        codeSnippet: getCodeSnippet(content, line),
        remediation: "Use https:// instead of http:// to prevent man-in-the-middle attacks.",
      }));
    }
  }

  return findings;
}
