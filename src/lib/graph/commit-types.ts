import type { CommitType } from "@/generated/api-types";

export type { CommitType };

/**
 * Every kind of commit, in the order the graph's badges list them. `CommitType` is
 * generated from the Rust classifier's list, so the type checker refuses this object if
 * it leaves a kind out or adds one.
 */
const BADGE_ORDER: Record<CommitType, true> = {
  feat: true,
  fix: true,
  refactor: true,
  perf: true,
  docs: true,
  test: true,
  build: true,
  ci: true,
  chore: true,
  security: true,
  revert: true,
};

/** The kinds of commit that classification gives, in the order of `BADGE_ORDER`. */
export const COMMIT_TYPES: readonly CommitType[] = Object.keys(BADGE_ORDER) as CommitType[];
