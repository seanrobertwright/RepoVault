import { COMMIT_TYPES, type CommitType } from "@/lib/graph/classifier/types";
import type { GraphEdge as Edge } from "@/generated/api-types";
import { BADGE_COLORS as BADGE_COLOR_NUMBERS } from "./scene/badge-palette";

/**
 * Pure parse/derive helpers + the badge palette for the CommitDrawer (DRAWER-02/03).
 *
 * No React / Pixi / fetch imports — jsdom-free so it is fast-tested in the node env
 * (RESEARCH Pitfall 5). All third-party JSON parsing is guarded so a malformed
 * `CommitClassification.types`/`domains` string can never throw into render.
 */

/** `#rrggbb` string from a 24-bit color number (single source of truth reuse). */
function toHex(n: number): string {
  return "#" + n.toString(16).padStart(6, "0");
}

/**
 * Fixed 11-type badge palette as CSS hex strings (D-13 / UI-SPEC Badge Semantic
 * Color Table). DERIVED from `scene/badge-palette.ts` (the Pixi-number source of
 * truth 24-04 already uses for canvas badges) so the drawer badges and the canvas
 * badges can never drift apart. Theme-independent by construction.
 */
export const BADGE_COLORS = Object.fromEntries(
  COMMIT_TYPES.map((t) => [t, toHex(BADGE_COLOR_NUMBERS[t])])
) as Record<CommitType, string>;

/** Neutral fallback for an unknown/unclassified type (mirrors badge-palette). */
export const BADGE_FALLBACK_COLOR = "#9ca3af";

/** Color for a (possibly unknown) type string, never undefined/NaN. */
export function badgeColorForType(type: string): string {
  return (BADGE_COLORS as Record<string, string>)[type] ?? BADGE_FALLBACK_COLOR;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}

/**
 * Parse the raw `CommitClassification.types`/`domains` JSON-string arrays into
 * string lists. Guarded: any nullish / non-JSON / non-array input yields `[]`,
 * never throws (DRAWER-03 / V7 error handling).
 */
export function parseClassification(
  types: string | null | undefined,
  domains: string | null | undefined
): { types: string[]; domains: string[] } {
  return {
    types: parseJsonStringArray(types),
    domains: parseJsonStringArray(domains),
  };
}

/**
 * Parent shas of `sha`, ordered by `parentIndex` ([0] = first parent / trunk).
 * Filters `edges` to those whose `childSha === sha` (DRAWER-02).
 */
export function deriveParents(edges: Edge[], sha: string | null): string[] {
  if (!sha) return [];
  return edges
    .filter((e) => e.childSha === sha)
    .slice()
    .sort((a, b) => a.parentIndex - b.parentIndex)
    .map((e) => e.parentSha);
}
