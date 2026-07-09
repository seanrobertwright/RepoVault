// Public API barrel for the GitGowen layout engine (Phase 23).
// Keep this file framework-free (no Prisma, no React, no Pixi imports) — it is
// under the plan-01 ESLint no-restricted-imports guard and the no-framework test.
// The persist.ts adapter (Prisma-backed) is added to this barrel in plan 04.
//
// Consumers (Phase 24's useGraphLayout hook) import everything they need from
// "@/lib/graph/layout": the pure compute entry point, the version/spacing
// constants, and the DTO types.

// Import-then-export the version leaf to mirror the classifier.ts cycle-break
// shape (classifier imports CLASSIFYING_VERSION from ./classifier/version then
// re-exports it), keeping version.ts the single source of truth (D-03).
import { LAYOUT_VERSION } from "./version";
export { LAYOUT_VERSION };

export { LAYOUT_SPACING } from "./spacing";
export { layout } from "./engine";

// persist.ts is the barrel's only Prisma-touching re-export (Pitfall 7). It is
// on the plan-01 ESLint ignore list and excluded from no-framework.test.ts.
export { computeAndPersistLayout } from "./persist";

export type {
  LayoutCommit,
  LayoutInput,
  Position,
  Edge,
  LayoutResult,
} from "./types";
export { LayoutCycleError } from "./types";
