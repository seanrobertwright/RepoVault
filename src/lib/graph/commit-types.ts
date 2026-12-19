/**
 * The kinds of commit that classification gives, in the order the graph's badges list
 * them. The Rust classifier (crates/core/src/classify) uses the same list.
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
