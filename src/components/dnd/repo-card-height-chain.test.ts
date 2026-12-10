import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

// Source-level re-removal REGRESSION GUARD for the dashboard equal-height chain (D-06).
//
// IMPORTANT: This is NOT a visual equal-height test. A jsdom class-presence render
// CANNOT detect a broken CSS `height:100%` chain — jsdom does not do layout — which is
// precisely why 25-03's render tests passed while the real dashboard cards still
// shrink-wrapped their content. Visual equal-height is re-validated by HUMAN UAT
// (25-UAT Test 6), never here.
//
// This test's only job is to fail loudly if either intermediate wrapper's `h-full`
// is removed again, re-breaking the definite-height chain:
//   grid item (stretched) -> dashboard-client grid-item wrapper `h-full`
//     -> DraggableRepoCard root wrapper `h-full` -> RepoCard's existing `h-full` + `mt-auto`.
// It is a pure Node fs read + string assertion — no React render, no dnd-kit, no jsdom.

const draggableSource = readFileSync(
  join(process.cwd(), "src/components/dnd/draggable-repo-card.tsx"),
  "utf8",
);
const dashboardSource = readFileSync(
  join(process.cwd(), "src/components/dashboard/dashboard-client.tsx"),
  "utf8",
);

describe("dashboard repo-card equal-height wrapper chain (D-06)", () => {
  it("DraggableRepoCard root wrapper className leads with h-full", () => {
    expect(draggableSource).toContain("h-full ${isDragging");
  });

  it("dashboard grid-item wrapper carries h-full", () => {
    expect(dashboardSource).toContain("relative group/card h-full");
  });
});
