// Public API barrel for the GitGowen layout engine (Phase 23).
// Keep this file framework-free (no Prisma, no React, no Pixi imports) — it is
// under the plan-01 ESLint no-restricted-imports guard and the no-framework test.
// The persist.ts adapter (Prisma-backed) is added to this barrel in plan 04.
//
// Opening a graph lays it out in Rust (crates/core/src/layout.rs). This engine
// stays only for the TypeScript sync, which stores the layout after each sync
// (computeAndPersistLayout), until the sync moves to Rust in #63. Both engines are
// held to the test graphs in src/__tests__/fixtures/layout. The UI takes the
// layout's types from @/generated/api-types, and only LAYOUT_SPACING from here.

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
