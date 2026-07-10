import { COMMIT_TYPES, type CommitType } from "@/lib/graph/classifier/types";

/**
 * Fixed 11-type commit-classification badge palette (GRAPH-10 / D-13).
 *
 * These hexes are THEME-INDEPENDENT: unlike the lane colors (which re-tint per
 * `[data-theme]`), badge meaning must stay learnable, so the palette never
 * changes when a theme switches — only the canvas/lanes re-theme. Keys are the
 * exact Phase 17 `COMMIT_TYPES` taxonomy; values are the UI-SPEC §"Badge
 * Semantic Color Table" hexes as Pixi tint numbers.
 *
 * Pixi-free (numbers only) so the palette + JSON-parse logic is jsdom-testable
 * (RESEARCH Pitfall 5); `badges.ts` consumes the numbers.
 */
export const BADGE_COLORS: Record<CommitType, number> = {
  feat: 0x22c55e, // green — new capability
  fix: 0xef4444, // red — the canonical "red = fix"
  refactor: 0xa855f7, // purple — structural, no behavior delta
  perf: 0xeab308, // yellow — performance / speed
  docs: 0x3b82f6, // blue — the canonical "blue = docs"
  test: 0x14b8a6, // teal — test coverage
  build: 0x94a3b8, // slate — build/tooling
  ci: 0x6366f1, // indigo — CI pipeline
  chore: 0x71717a, // zinc — housekeeping
  security: 0xd946ef, // fuchsia — high-salience, distinct from fix red
  revert: 0xf97316, // orange — reversal, distinct from perf yellow
};

/** Neutral fallback so an unknown/empty type never yields NaN/undefined tint. */
export const BADGE_FALLBACK_COLOR = 0x9ca3af;

/** Type-guard: is `t` one of the 11 fixed commit types? */
function isCommitType(t: string): t is CommitType {
  return (COMMIT_TYPES as readonly string[]).includes(t);
}

/**
 * Fixed hex for a commit type (D-13). Returns `BADGE_FALLBACK_COLOR` for an
 * unknown/empty type — the result is theme-independent by construction.
 */
export function badgeColorForType(type: string): number {
  return isCommitType(type) ? BADGE_COLORS[type] : BADGE_FALLBACK_COLOR;
}

/**
 * Parse a `CommitClassification.types` JSON-string array and return its primary
 * (first) type, or `null` when the input is nullish, not valid JSON, not an
 * array, empty, or its first entry is not a string. Never throws.
 */
export function primaryType(typesJson: string): string | null {
  if (typeof typesJson !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(typesJson);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const first = parsed[0];
    return typeof first === "string" ? first : null;
  } catch {
    return null;
  }
}
