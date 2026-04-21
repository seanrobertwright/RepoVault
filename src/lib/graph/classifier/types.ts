/**
 * Shared classifier types — mirrors the Pydantic Literal enums in
 * python-agent/models.py (single source of truth established in Plan 17-01).
 *
 * Keep these in sync with python-agent/models.py if the taxonomy changes.
 */

export const COMMIT_TYPES = [
  "feat",
  "fix",
  "refactor",
  "perf",
  "docs",
  "test",
  "build",
  "ci",
  "chore",
  "security",
  "revert",
] as const;
export type CommitType = (typeof COMMIT_TYPES)[number];

export const DOMAINS = ["auth", "db", "ui", "api", "infra"] as const;
export type Domain = (typeof DOMAINS)[number];

export interface DiffFile {
  filename: string;
  additions: number;
  deletions: number;
  status: string;
}

export interface TruncatedFiles {
  count: number;
  linesOmitted: number;
}

export interface DiffSummary {
  files: DiffFile[];
  truncatedFiles: TruncatedFiles | null;
}

export interface CommitInput {
  sha: string;
  message: string;
  diffSummary: DiffSummary;
}

export interface ClassifyRequest {
  commits: CommitInput[];
  includeExplanation: boolean;
}

export interface ClassifyResult {
  sha: string;
  type: CommitType;
  domains: Domain[];
  explanation: string | null;
}

export interface ClassifyResponse {
  results: ClassifyResult[];
}
