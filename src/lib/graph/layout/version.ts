/**
 * Leaf module holding the layout schema version (LAYOUT-08, D-03).
 *
 * `engine.ts` stamps it into results and `persist.ts` writes it to
 * `CommitLayout` on every row. Keeping the single source of truth in this
 * dependency-free leaf lets both `engine.ts` and `persist.ts` import it without
 * an import cycle (mirrors the `classifier/version.ts` pattern).
 *
 * Bump this constant to force a one-time full recompute: every persisted row
 * with `layoutVersion < LAYOUT_VERSION` is treated as stale on read and
 * re-selected for recompute. This is the lock-and-append escape hatch (D-03).
 */
export const LAYOUT_VERSION = 1;
