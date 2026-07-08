/**
 * Leaf module holding the classifier schema version (COST-03, Pitfall 5).
 *
 * `classifier.ts` imports `deterministic.ts`, and `deterministic.ts` needs
 * `CLASSIFYING_VERSION` to stamp its rows. Importing the const back from
 * `classifier.ts` would create an import cycle
 * (classifier → deterministic → classifier). Keeping the single source of
 * truth in this dependency-free leaf breaks the cycle: both `classifier.ts`
 * and `deterministic.ts` import it from here.
 *
 * Bump this constant to force a full re-classify on the next run — every row
 * with `classifyingVersion < CLASSIFYING_VERSION` is re-selected as pending.
 */
export const CLASSIFYING_VERSION = 1;
