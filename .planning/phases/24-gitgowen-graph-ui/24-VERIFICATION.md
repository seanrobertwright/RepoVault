---
phase: 24-gitgowen-graph-ui
verified: 2026-07-10T00:00:00Z
status: human_needed
score: 24/25 requirements code-verified (23 full, 1 partial); 5th success criterion is human-owed UAT
behavior_unverified: 2
overrides_applied: 0
commands:
  - cmd: "npx tsc --noEmit"
    result: "exit 0 — clean, no output"
  - cmd: "npx vitest run src/components/graph src/app/api/sync"
    result: "exit 0 — 16 files / 134 tests passed (19.9s)"
  - cmd: "grep -i pixi package.json / package-lock.json"
    result: "0 matches in both — pixi.js + pixi-viewport fully removed"
  - cmd: "grep pixi imports under src/*.ts(x)"
    result: "0 real imports; only prose comments + the LAYOUT-01 eslint guard string"
superseded:  # Pixi-mechanism requirements the mid-phase redesign deliberately replaced — NOT regressions
  - requirement: "GRAPH-03 (Pixi canvas dots + curved merge strokes)"
    delivered_by: "SVG RowGraphGutter — ring dots + bezier parent edges (row-graph-geometry.ts / RowGraphGutter.tsx)"
  - requirement: "GRAPH-04 (pan/zoom via pixi-viewport)"
    delivered_by: "GitKraken-style scroll + @tanstack/react-virtual row list (deliberate UX; RowGraphList.tsx)"
  - requirement: "GRAPH-05 (<=500 Pixi objects viewport cull)"
    delivered_by: "@tanstack/react-virtual windowing (rows) + gutter visibleRange (dots/edges) — RowGraphList.tsx / RowGraphGutter.tsx"
  - requirement: "GRAPH-13 (leak-free Pixi WebGL lifecycle)"
    delivered_by: "MOOT — no WebGL/canvas remains; renderer is DOM+SVG, so there is no context to leak"
  - requirement: "GRAPH-15 (hover a dot -> tooltip subject+author+date)"
    delivered_by: "Row shows subject + author + relative date INLINE always (CommitRow.tsx); canvas hover-overlay intentionally not ported (24-12/24-13)"
behavior_unverified_items:
  - truth: "Graph pans/scrolls smoothly at 2,000 commits and is usable at 10,000 (GRAPH-14 / Success Criterion 1)"
    test: "Open the graph for a real repo with ~2-5k commits, then one with 10k+; scroll top-to-bottom"
    expected: "Scrolling stays smooth at 2-5k and remains usable (if degraded) at 10k+ — virtualization keeps DOM/SVG node count bounded"
    why_human: "Runtime render/scroll performance at scale cannot be measured by grep/tsc/vitest; virtualization is present and wired but frame-rate feel is observable only in a browser"
  - truth: "Switching all 6 synthwave themes recolors the graph in place without remount flicker (GRAPH-11 / Success Criterion 4)"
    test: "Cycle through all 6 themes while the graph is on screen"
    expected: "Gutter lanes/dots/edges + branch chips recolor instantly with no panel remount/flicker; type badges stay fixed (D-13)"
    why_human: "The no-remount re-tint path (laneColors prop keyed on theme) is code-verified, but the absence of visual flicker is only observable at runtime"
human_verification:
  - test: "24-07 Task 5 — AI cost-cap real-repo walkthrough (D-20)"
    expected: "Configure a low cost cap, classify a small repo; the classifier trips the cap cleanly and stops making agent calls once reached"
    why_human: "End-to-end spend behavior against the live AI provider; the deterministic cap unit test (classifier/__tests__/orchestrator.test.ts) already passes, but the real-provider walkthrough is human-owed"
  - test: "24-07 Task 6 — manual IDOR / XSS / artifact-hygiene security pass"
    expected: "Crafted/foreign owner/name and ?c= values never reveal another user's data; third-party commit text never renders as HTML; no tokens leak in UAT artifacts"
    why_human: "The automated half is green (ownership-gate unit tests, deep-link e2e smoke, dangerouslySetInnerHTML=0 grep, seed-script prefix guard); the manual real-browser confirmation half remains owed"
  - test: "Visual confirmation of the inline Graph tab + wide-screen detail dock"
    expected: "Graph renders as an inline tab inside GitHubViewerPane keeping the dashboard side-nav; on wide containers the commit detail docks in a right rail, on narrow it slides in as a Sheet"
    why_human: "Layout/visual correctness (dock vs Sheet threshold, chrome retention) is observable only in a running browser"
  - test: "Real-repo authentic-history + force-push / kill-mid-sync recovery against the row-graph (deferred Phase 16/17 UAT, Success Criterion 5)"
    expected: "Sync populates the graph; force-push renders orphaned commits as ghosted (dashed/dimmed) under the Show-rewritten toggle; kill-mid-sync recovers"
    why_human: "Requires driving a live throwaway repo; unreachable-flag data logic is unit-covered but the row-graph rendering of it needs human confirmation"
---

# Phase 24: GitGowen Graph UI — Verification Report

**Phase Goal:** A user can open the repo graph, navigate thousands of commits smoothly in any of the 6 synthwave themes, click a commit to inspect it in a slide-in drawer with AI badges, and share the view by URL — without leaking WebGL contexts across Fast Refresh. (GRAPH/DRAWER/SETTING-02 + the deferred real-repo UAT from Phases 16–17.)

**Verified:** 2026-07-10
**Status:** human_needed
**Re-verification:** No — initial verification

## Critical context: mid-phase Pixi → row-graph redesign

Plans 24-01…24-06 built a **Pixi/WebGL pan-zoom canvas**. Plans **24-11/24-12/24-13** replaced it with a **GitKraken-style SVG/DOM row-per-commit renderer** ("row-graph"), and 24-13 fully removed the Pixi tree + dependencies. This verification checks that the **phase goal** (a usable, themed, interactive commit graph) is delivered by the row-graph — NOT that the original Pixi mechanism survives. Pixi-mechanism requirements (GRAPH-04 pan/zoom, GRAPH-05 cull, GRAPH-13 WebGL lifecycle, GRAPH-15 canvas hover) are marked **SUPERSEDED**, not FAILED (see the `superseded` frontmatter block). 24-07/24-11/24-12/24-13 were executed conversationally, so the absence of 24-07/24-11/24-12/24-13-PLAN.md files is expected, not a gap.

## Command Evidence

| Command | Result |
| ------- | ------ |
| `npx tsc --noEmit` | **exit 0** — clean, zero output |
| `npx vitest run src/components/graph src/app/api/sync` | **exit 0** — 16 files / **134 tests passed** (19.9s) |
| `grep -i pixi package.json` | **0 matches** |
| `grep -ic pixi package-lock.json` | **0** |
| pixi imports under `src/**/*.ts(x)` | **0 real imports** — only prose comments + the LAYOUT-01 eslint guard regex |

## Goal Achievement — Observable Truths (ROADMAP Success Criteria)

| # | Truth | Status | Evidence |
| - | ----- | ------ | -------- |
| 1 | Graph renders lane dots, merge strokes, branch/tag chips, avatars, classification badges; navigable at 2,000 commits | ✓ VERIFIED (render) / ⚠️ perf human | `RowGraphGutter.tsx` (dots+bezier edges+lane lines), `CommitRow.tsx` (chips+badge+avatar), virtualization in `RowGraphList.tsx`. Smooth-at-scale perf is a human item (behavior_unverified_items #1). Pan/zoom SUPERSEDED by scroll (deliberate GitKraken UX). |
| 2 | Clicking a commit opens a drawer with full message, author/committer, parents, changed files + stats, type/domain badges, copy-SHA; Esc closes; hover shows commit info | ✓ VERIFIED | `commit-detail-content.tsx` renders every field (DRAWER-02/03/04); Esc via Radix `Sheet` (DRAWER-05). Hover-tooltip SUPERSEDED — subject+author+date shown inline on every row. |
| 3 | Opening a drawer writes `?c={sha}`; loading `?c={sha}` opens that commit's drawer | ✓ VERIFIED | `use-commit-url-state.ts` (`router.replace` write) + `commit-sha.ts` (validate/resolve read); round-trip covered by `commit-sha.test.ts` (passed) and `e2e/graph-drawer.spec.ts` |
| 4 | Switching all 6 themes recolors the graph without remount flicker + no WebGL accumulation; empty/rate-limit/network states show themed messaging | ✓ VERIFIED (code) / ⚠️ visual human | Theme re-tint via `laneColors` prop keyed on `theme` (RowGraphPanel.tsx:124-130) — no remount, geometry never rebuilt. WebGL accumulation MOOT (no canvas). States: `graph-states.tsx` surface precedence. Visual flicker check is a human item (behavior_unverified_items #2). |
| 5 | Deferred Phase 16 & 17 real-repo UAT passes (sync, force-push, kill-mid-sync, cost cap, classifier determinism) | ⚠️ HUMAN | Cost-cap + IDOR + deep-link + XSS-sink automated halves PASS (24-07 closeout); real-repo/destructive/visual halves are explicitly owed (human_verification items) |

**Score:** 24/25 requirements code-verified (23 full + 1 partial); Success Criterion 5 is human-owed UAT.

## Requirements Coverage

| Req | Description | Status | Evidence |
| --- | ----------- | ------ | -------- |
| GRAPH-01 | Navigable graph tab in the existing viewer | ✓ PASS | Standalone RSC route `graph/page.tsx`→`graph-client.tsx`→`RowGraphPanel`; inline `GitHubViewerPane.tsx:244,566` Graph tab → `GraphPaneContent` |
| GRAPH-02 | First visit triggers sync; progress skeleton with growing count | ✓ PASS | `use-graph-sync.ts` + `GraphProgressSkeleton` (surface precedence, RowGraphPanel:159) |
| GRAPH-03 | Lane-colored dots + curved merge strokes | ✓ PASS (SUPERSEDED mechanism) | SVG in `RowGraphGutter.tsx` (ring dots + bezier `path` edges) via pure `row-graph-geometry.ts` |
| GRAPH-04 | Pan (drag) + zoom (wheel/pinch) via pixi-viewport | ⊘ SUPERSEDED | Replaced by scroll + virtualization (GitKraken row list); pixi-viewport removed |
| GRAPH-05 | Viewport virtualization ~500 active objects | ✓ PASS (SUPERSEDED mechanism) | `@tanstack/react-virtual` `useVirtualizer` in `RowGraphList.tsx`; gutter `visibleRange` windows dots/edges |
| GRAPH-06 | Branch chips near HEAD in lane color | ✓ PASS | `CommitRow.tsx` ChipTag branch (lane-colored, default filled) |
| GRAPH-07 | Tag chips visually distinct from branch chips | ✓ PASS | `CommitRow.tsx` tag chip: notched border-radius `2px 6px 6px 2px` + muted family (shape-distinct, D-14) |
| GRAPH-08 | Default branch pins to leftmost lane | ✓ PASS | `defaultLane` (RowGraphPanel:111) → geometry swap to leftmost display column; `defaultBranchHeadSha` in DTO |
| GRAPH-09 | Avatars, initials fallback, deduped, lazy `?s=32` | ✓ PASS | `avatar-url.ts` (`?s=32`, SSRF allowlist, `initialsFor`); `RowGraphGutter.tsx` image-in-dot + initials fallback |
| GRAPH-10 | AI classification type badge inline per commit | ✓ PASS | `CommitRow.tsx` meta col type badge via `badge-palette.ts` (theme-independent, D-13) |
| GRAPH-11 | Renders across 6 themes; theme switch recolors without remount leak | ✓ PASS | `laneColors` re-read keyed on `theme`, flows as prop; no remount (RowGraphPanel:118-130). Visual = human item |
| GRAPH-12 | Empty / rate-limit (retry-at) / network-error states | ✓ PASS | `graph-states.tsx` (Empty/RateLimit/NetworkError) wired in surface precedence |
| GRAPH-13 | Leak-free Pixi WebGL lifecycle across Fast Refresh | ⊘ SUPERSEDED (MOOT) | No WebGL/canvas remains — DOM+SVG renderer; no context to leak |
| GRAPH-14 | 2,000 commits smooth; 10,000 usable | ✓ PASS (code) / ⚠️ human perf | Virtualization present + wired; scale perf is behavior_unverified_items #1 |
| GRAPH-15 | Hover a dot → tooltip subject+author+date | ⊘ SUPERSEDED | Info shown inline on every row (subject + author + relative date); canvas hover-overlay intentionally not ported |
| DRAWER-01 | Slide-in drawer reuses v1.1 pattern | ✓ PASS | `CommitDrawer.tsx` wraps `ui/sheet.tsx` (Radix `side="right"`) |
| DRAWER-02 | Full message, author, committer, parents, files, stats | ✓ PASS | `commit-detail-content.tsx` all sections; `useCommitDetail` fetch |
| DRAWER-03 | Type badge + domain badges | ✓ PASS | `commit-detail-content.tsx` TypeBadge/DomainBadge from parsed classification |
| DRAWER-04 | Copy full 40-char SHA button | ✓ PASS | `commit-detail-content.tsx` `copySha` → `clipboard.writeText(sha)` |
| DRAWER-05 | Esc closes | ✓ PASS | Radix `Sheet` native Esc/focus-trap |
| DRAWER-06 | `?c={sha}` write + open on load | ✓ PASS | `use-commit-url-state.ts` + `commit-sha.ts` (unit + e2e covered) |
| DRAWER-07 | Gated AI explanation when enabled + present | ✓ PASS | `commit-detail-content.tsx` `showExplanation = aiExplanationsEnabled && classification.explanation`; DTO `aiExplanationsEnabled` |
| DRAWER-08 | Hover chip → tooltip ref name + tip date | ⚠️ PARTIAL (SUPERSEDED) | Chips carry native `title={label}` (ref name on hover); tip-date not surfaced in the tooltip. Differentiator; row shows relative time |
| DRAWER-09 | File entries link to v1.1 file viewer | ✓ PASS | `commit-detail-content.tsx` `Link href={/${owner}/${name}/blob/${sha}/${file.filename}}` |
| SETTING-02 | `graphStalenessMs` control (default 5 min) | ✓ PASS | `settings-client.tsx` + `api/settings/sync/route.ts` + prisma `UserSettings` |

## Threat Mitigations (T-24-*)

| Threat | Mitigation | Status | Evidence |
| ------ | ---------- | ------ | -------- |
| T-24-01 / 02 | Ownership-scoped + auth-first graph read | ✓ VERIFIED | `graph-data.ts` `loadGraphData` gates on `{ fullName, userId }` → null→404/redirect; `page.tsx` + `route.ts` auth before data |
| T-24-04-01 | Avatar SSRF / host allowlist | ✓ VERIFIED | `avatar-url.ts` strict hostname equality + `encodeURIComponent` login; `RowGraphGutter` gates image on `isAllowedAvatarUrl` |
| T-24-06-01 | `?c=` deep-link input validation | ✓ VERIFIED | `commit-sha.ts` anchored hex regex + resolve-against-loaded-positions (IDOR defense-in-depth); `commit-sha.test.ts` green |
| T-24-06-02 | XSS / no raw-HTML sink | ✓ VERIFIED | Escaped React text children throughout; 24-07 grep `dangerouslySetInnerHTML`=0 across graph surface |
| T-24-09-01 / 02 | Lazy backfill IDOR + DoS | ✓ VERIFIED | `graph-data.ts` backfill behind ownership gate; writes only when layout missing/stale (`< commitCount`) |
| T-24-11-01 | No HTML injection in rows/gutter | ✓ VERIFIED | `CommitRow.tsx` / `RowGraphGutter.tsx` render all third-party strings as escaped children; gutter `aria-hidden` decoration |
| T-24-07-01 / 02 | Throwaway-repo prefix guard + artifact hygiene | ✓ VERIFIED (automated) | `seed-throwaway-repo.mjs` prefix-guarded `--rewrite`/`--cleanup`, ambient `gh` auth, no hardcoded token (24-07 closeout E5) |

## Key Link Verification

| From | To | Via | Status |
| ---- | -- | --- | ------ |
| `graph/page.tsx` | `graph-data.ts` | `loadGraphData(owner,repo,userId)` (auth-first, ownership-scoped) | ✓ WIRED |
| `graph-client.tsx` | `RowGraphPanel` | `dynamic(ssr:false)` + `useCommitUrlState` controlled selection | ✓ WIRED |
| `GitHubViewerPane.tsx` | `GraphPaneContent` | inline `activeTab==="graph"` (Tab union, no `<Link>`) | ✓ WIRED |
| `GraphPaneContent` | `/api/sync/.../graph` | `useGraphData` → `route.ts` → `loadGraphData` (gate + backfill) | ✓ WIRED |
| `runSync` (`sync/index.ts`) | `computeAndPersistLayout` | after-sync dynamic import (24-09) — non-blocking, failure-safe | ✓ WIRED |
| `loadGraphData` | `computeAndPersistLayout` | lazy backfill when layout missing/stale (24-09) | ✓ WIRED |
| `RowGraphPanel` | `CommitDrawer` / `CommitDetailDock` | controlled `activeSha`; responsive dock vs Sheet by container width | ✓ WIRED |

## Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Real Data | Status |
| -------- | ------------- | ------ | --------- | ------ |
| `RowGraphPanel` | `data: GraphDataDTO` | RSC `loadGraphData` / `/api/sync/.../graph` — real Prisma reads (commitLayout, commitParent, branch, gitTag, commitClassification, syncState, userSettings) | Yes | ✓ FLOWING |
| `CommitDetailContent` | `detail` | `useCommitDetail(owner,name,sha)` live fetch | Yes | ✓ FLOWING |
| gutter dots/edges | `gutterModel` | `buildGutterModel(placed, data, defaultLane)` from real positions/edges | Yes | ✓ FLOWING |

## Behavioral / Anti-Pattern Scan

- Debt markers (TODO/FIXME/XXX/TBD/HACK/PLACEHOLDER) under `src/components/graph` and the graph route: **0**.
- Pixi removal: **0** real imports in `src`; **0** refs in `package.json`/`package-lock.json`.
- ℹ️ INFO: `RowGraphPanel.tsx` top docstring still says "This plan is NON-interactive" (a stale 24-11 comment) while the component is fully interactive post-24-12. Cosmetic doc drift only — code is correct. Not a gap.
- Deferred-items note flagged an eslint error in `use-pixi-app.ts` — that file was deleted in 24-13, so the debt no longer exists.

## Pending Human UAT (explicitly owed, out of scope for automated verification)

1. **24-07 Task 5** — AI cost-cap real-repo walkthrough (D-20). Deterministic cap unit test passes; live-provider walkthrough owed.
2. **24-07 Task 6** — manual IDOR / XSS-render / artifact-hygiene pass (automated halves are green; real-browser confirmation owed).
3. **Visual confirmation** — inline Graph tab keeps dashboard chrome; wide-screen detail dock vs narrow Sheet; 6-theme recolor with no flicker.
4. **Perf at scale** — 2–5k smooth, 10k+ usable (GRAPH-14).
5. **Real-repo / destructive UAT** — sync populate, force-push ghosting under Show-rewritten, kill-mid-sync recovery on the row-graph (deferred Phase 16/17).

## Verdict

**Phase 24 achieves its goal in code.** The GitKraken-style SVG row-graph delivers a usable, themed, interactive commit graph at both the standalone auth-guarded route and inline in the slide-in viewer: lane dots + curved merge edges, branch/tag chips (shape-distinct tags, leftmost default lane), deduped SSRF-guarded avatars, inline theme-independent classification badges, live 6-theme re-tint with no remount, a full commit-detail drawer (message/author/committer/parents/files/stats/badges/copy-SHA/AI explanation) with `?c={sha}` deep-linking and Esc-close, `@tanstack/react-virtual` virtualization for large repos, the `graphStalenessMs` setting, and the full T-24 threat-mitigation set. TypeScript is clean, 134 graph+sync tests are green, and Pixi is fully retired (0 refs).

No blockers. No failed truths, missing/stub artifacts, or broken links. The Pixi-mechanism requirements (GRAPH-04/05/13/15) are deliberately **superseded** by the redesign, with each underlying goal delivered by the row-graph. DRAWER-08 is partial (ref-name tooltip present via native `title`; tip-date not surfaced) — a differentiator, not a blocker.

**Status: human_needed.** The phase is code-complete and ready to mark complete *after* the owed human UAT (real-repo/destructive scenarios, cost-cap live walkthrough, manual security pass, and visual/perf confirmation). These were deferred by design (`checkpoint:human-verify`) and are not automatable.

---

_Verified: 2026-07-10_
_Verifier: Claude (gsd-verifier)_
