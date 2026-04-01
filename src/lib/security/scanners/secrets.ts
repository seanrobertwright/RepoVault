import { basename, relative } from "path";
import { createFinding, walkFiles, readTextFile, getLineNumber, getCodeSnippet } from "./base";
import type { Finding } from "../types";

const TEST_ID = "secrets";
const TEST_NAME = "Secrets Detection";

const ENV_PATTERNS = [
  { pattern: /AKIA[A-Z0-9]{16}/g, label: "AWS access key", severity: "critical" as const },
  { pattern: /AIza[A-Za-z0-9_\\-]{35}/g, label: "GCP API key", severity: "critical" as const },
  { pattern: /AccountKey=[A-Za-z0-9+/=]{40,}/g, label: "Azure account key", severity: "critical" as const },
];

const SOURCE_PATTERNS = [
  { pattern: /-----BEGIN\s+(RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g, label: "Private key", severity: "critical" as const },
  { pattern: /(api[_-]?key|secret[_-]?key|password|token|private[_-]?key)\s*[:=]\s*["'][^"']{8,}["']/gi, label: "API key/secret/token", severity: "high" as const },
  { pattern: /sk_(live|test)_[A-Za-z0-9]{20,}/g, label: "Stripe secret key", severity: "critical" as const },
  { pattern: /ghp_[A-Za-z0-9]{36}/g, label: "GitHub personal access token", severity: "critical" as const },
];

export async function scanSecrets(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const files = await walkFiles(repoDir);

  for (const filePath of files) {
    const relPath = relative(repoDir, filePath);
    const name = basename(filePath);

    // Check for .env files (not .env.example)
    if (name === ".env" || (name.startsWith(".env.") && !name.includes("example"))) {
      const content = await readTextFile(filePath);
      if (!content) continue;

      // Check for cloud credential patterns in env files
      for (const { pattern, label, severity } of ENV_PATTERNS) {
        pattern.lastIndex = 0;
        const matches = [];
        let match;
        while ((match = pattern.exec(content)) !== null) matches.push(match);
        for (const m of matches) {
          const line = getLineNumber(content, m.index);
          findings.push(createFinding(TEST_ID, TEST_NAME, severity, `${label} exposed in ${relPath}`, {
            file: relPath,
            line,
            codeSnippet: getCodeSnippet(content, line),
            remediation: `Remove credentials from ${name}. Use a secrets manager or environment-specific configuration.`,
          }));
        }
      }

      // Flag .env file existence with secrets-like content
      if (/(?:password|secret|key|token)\s*=/i.test(content)) {
        findings.push(createFinding(TEST_ID, TEST_NAME, "high", `Environment file ${relPath} contains potential secrets`, {
          file: relPath,
          remediation: `Add ${name} to .gitignore and use a secrets manager. Provide .env.example with placeholder values.`,
        }));
      }
      continue;
    }

    // Check source files for secret patterns
    const content = await readTextFile(filePath);
    if (!content) continue;

    for (const { pattern, label, severity } of SOURCE_PATTERNS) {
      pattern.lastIndex = 0;
      const matches = [];
      let match;
      while ((match = pattern.exec(content)) !== null) matches.push(match);
      for (const m of matches) {
        const line = getLineNumber(content, m.index);
        findings.push(createFinding(TEST_ID, TEST_NAME, severity, `${label} found in ${relPath}`, {
          file: relPath,
          line,
          codeSnippet: getCodeSnippet(content, line),
          remediation: `Move to environment variable or secrets manager. Never commit credentials to source control.`,
        }));
      }
    }
  }

  return findings;
}
