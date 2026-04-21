// Shared DTOs for Phase 16+ graph / sync / layout / classifier.
// Keep this file framework-free (no Prisma, no React, no Pixi imports).
// Downstream plans (16-02/03/04, Phases 17/18) import from here.

export interface GitHubCommit {
  sha: string;
  commit: {
    author: { name: string; email: string; date: string };
    committer: { name: string; email: string; date: string };
    message: string;
  };
  author: { login: string } | null;
  committer: { login: string } | null;
  parents: Array<{ sha: string }>;
  stats?: { additions: number; deletions: number; total: number };
  files?: Array<{
    filename: string;
    additions: number;
    deletions: number;
    status: string;
  }>;
}

export interface GitHubBranch {
  name: string;
  commit: { sha: string };
  protected: boolean;
}

export interface GitHubTag {
  name: string;
  commit: { sha: string };
}

export interface PullRequestNode {
  number: number;
  title: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  author: { login: string } | null;
  baseRefName: string;
  headRefName: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  mergeCommit: { oid: string } | null;
}

export type SyncJobKind = "full" | "incremental";
export type SyncJobStatus = "queued" | "running" | "completed" | "failed";

export interface SyncStatus {
  status: SyncJobStatus;
  progress: number;
  total: number | null;
  lastError: string | null;
}

export interface SyncOptions {
  cap?: number; // default 2000 — see CONTEXT.md §Initial-fetch scope
  force?: boolean; // bypass pushed_at staleness gate
}

/**
 * GraphQL rate-limit surface — must be captured from response body, NOT headers.
 * See PITFALLS.md #4. Every GraphQL query used in Phase 16+ must include a
 * top-level `rateLimit { cost remaining resetAt nodeCount }` field.
 */
export interface GraphQLRateLimit {
  cost: number;
  remaining: number;
  resetAt: string; // ISO timestamp
  nodeCount: number;
}

export class SyncAlreadyInFlightError extends Error {
  constructor(public existingJobId: string) {
    super(`Sync already in flight: job ${existingJobId}`);
    this.name = "SyncAlreadyInFlightError";
  }
}

export class GitHubUnauthorizedError extends Error {
  constructor() {
    super("GitHub request returned 401");
    this.name = "GitHubUnauthorizedError";
  }
}

export class GitHubRateLimitedError extends Error {
  constructor(public resetAtMs: number) {
    super(
      `GitHub rate-limited; reset at ${new Date(resetAtMs).toISOString()}`
    );
    this.name = "GitHubRateLimitedError";
  }
}
