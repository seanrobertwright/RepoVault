import type { Position } from "@/lib/graph/layout";

/**
 * Validate + resolve the `?c={sha}` deep-link param (DRAWER-06 / T-24-06-01).
 *
 * This is the ONLY place the attacker-controllable `c` query value is ever
 * interpreted. Both exports are PURE (no `next/navigation`, no fetch, no router):
 * they cannot themselves leak the raw param anywhere — a caller can only ever act
 * on the FULL sha that `resolveCommitSha` returns, which is guaranteed to already
 * be present in the user-scoped `positions` set (loaded by the RSC page scoped to
 * `repo.userId`), or `null`.
 *
 * Security contract (see 24-06 threat register):
 *  - Malformed input (markup, path traversal, non-hex, over/under length) →
 *    `isValidShaParam` false → `resolveCommitSha` null → never fetched.
 *  - A well-formed but FOREIGN sha (not in `positions`) → null (IDOR defense in
 *    depth: a sha for a repo the user cannot see was never loaded into positions).
 *  - An ambiguous prefix (matches ≥2 positions) → null.
 */

/** Anchored 7–40 lowercase-hex test — the abbreviated..full git sha charset. */
const SHA_PARAM_RE = /^[0-9a-f]{7,40}$/;

/**
 * True iff `raw` (case-insensitively) is a 7–40 char hex string. Lowercases the
 * input first so `A1B2C3D` is accepted, then rejects anything else — empty,
 * non-hex, over/under length, and any path/markup payload.
 */
export function isValidShaParam(raw: string): boolean {
  if (typeof raw !== "string") return false;
  return SHA_PARAM_RE.test(raw.toLowerCase());
}

/**
 * Resolve a raw `?c=` value to a FULL sha from `positions`, or `null`.
 *
 * Returns null immediately for a null/invalid param (never interpreted further).
 * Otherwise matches by exact sha equality first, then by unique prefix; returns
 * the full matched `sha` only when exactly one position matches, else null.
 */
export function resolveCommitSha(
  raw: string | null,
  positions: Position[]
): string | null {
  if (raw == null || !isValidShaParam(raw)) return null;
  const candidate = raw.toLowerCase();

  // Exact match wins (a full 40-char sha that is present).
  for (const p of positions) {
    if (p.sha.toLowerCase() === candidate) return p.sha;
  }

  // Otherwise a UNIQUE prefix match; any ambiguity resolves to null.
  let match: string | null = null;
  for (const p of positions) {
    if (p.sha.toLowerCase().startsWith(candidate)) {
      if (match !== null && match !== p.sha) return null;
      match = p.sha;
    }
  }
  return match;
}
