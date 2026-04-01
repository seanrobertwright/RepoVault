import { relative } from "path";
import { createFinding, walkFiles, readTextFile, getLineNumber, getCodeSnippet } from "./base";
import type { Finding } from "../types";

const TEST_ID = "supply-chain";
const TEST_NAME = "Supply Chain Risks";

const PATTERNS: { pattern: RegExp; label: string; severity: Finding["severity"]; remediation: string }[] = [
  {
    pattern: /curl\s+[^\n]*\|\s*(bash|sh|zsh)/g,
    label: "curl piped to shell",
    severity: "critical",
    remediation: "Download scripts to a file first, inspect them, then execute. Never pipe untrusted URLs directly to a shell.",
  },
  {
    pattern: /wget\s+[^\n]*\|\s*(bash|sh|zsh)/g,
    label: "wget piped to shell",
    severity: "critical",
    remediation: "Download scripts to a file first, inspect them, then execute.",
  },
  {
    pattern: /\beval\s*\(/g,
    label: "eval() usage — potential code injection",
    severity: "high",
    remediation: "Avoid eval(). Use safer alternatives like JSON.parse() or Function constructors with validated input.",
  },
  {
    pattern: /\bexec\s*\(/g,
    label: "exec() usage — potential command injection",
    severity: "high",
    remediation: "Use execFile() with argument arrays instead of exec() with string interpolation.",
  },
  {
    pattern: /\bFunction\s*\(/g,
    label: "Function() constructor — dynamic code execution",
    severity: "high",
    remediation: "Avoid dynamic code construction. Use static imports or validated configuration.",
  },
  {
    pattern: /base64_decode/g,
    label: "base64_decode obfuscation signal",
    severity: "medium",
    remediation: "Review whether base64 decoding is hiding malicious payloads. Ensure decoded content is validated.",
  },
  {
    pattern: /fromCharCode/g,
    label: "fromCharCode obfuscation signal",
    severity: "medium",
    remediation: "String.fromCharCode can be used to obfuscate malicious code. Review the surrounding context.",
  },
];

export async function scanSupplyChain(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const files = await walkFiles(repoDir);

  for (const filePath of files) {
    const relPath = relative(repoDir, filePath);
    const content = await readTextFile(filePath);
    if (!content) continue;

    for (const { pattern, label, severity, remediation } of PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const line = getLineNumber(content, match.index);
        findings.push(createFinding(TEST_ID, TEST_NAME, severity, `${label} in ${relPath}`, {
          file: relPath,
          line,
          codeSnippet: getCodeSnippet(content, line),
          remediation,
        }));
      }
    }
  }

  return findings;
}
