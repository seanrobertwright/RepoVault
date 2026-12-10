export const FINDING_STATUSES = ["open", "acknowledged", "dismissed"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export interface Finding {
  testId: string;
  testName: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  message: string;
  file?: string;
  line?: number;
  codeSnippet?: string;
  remediation?: string;
  // User review fields
  status?: FindingStatus;
  reviewNote?: string;
  reviewedAt?: string; // ISO datetime
  dismissedFrom?: "auto" | "manual";
  previousReportId?: string; // source report ID if auto-dismissed
}

/** What a review changes in a report, as the API sends it. */
export interface ReportReview {
  findings: string | null; // Finding[] as JSON
  reviewedScore: number | null;
  reviewedGrade: string | null;
  reviewedAt: string | null; // ISO datetime
  reviewNotes: string | null;
}

/** The answer to a review of one finding. */
export interface FindingReviewResult {
  finding: Finding;
  reviewedScore: number | null;
  reviewedGrade: ReportGrade | null;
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
  | "sbom"
  | "skill-audit";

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
  { id: "skill-audit", name: "Skill Security Audit", description: "AI assistant skills: permissions, exfiltration, execution risks", group: "local", icon: "🧩" },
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

/** The longest note on a finding or a sign-off, in UTF-16 code units, like `maxLength` in HTML. */
export const MAX_REVIEW_NOTE_LENGTH = 2000;
