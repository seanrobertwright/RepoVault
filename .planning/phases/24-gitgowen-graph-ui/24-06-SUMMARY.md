---
phase: 24-gitgowen-graph-ui
plan: 06
subsystem: ui
tags: [drawer, tooltip, url-state, deep-link, xss, idor, input-validation, sheet, react-query, clipboard]

# Dependency graph
requires:
  - phase: 24-05
    provides: "CommitGraphPanel with GraphToolbar + sync/staleness surfaces + showUnreachable ghosting toggle"
  - phase: 24-04
    provides: "scene decoration layers (pooled dots/chips/avatars/badges) + graph-data DTO (branches/tags/commitMeta) + scene/badge-palette BADGE_COLORS (Pixi numbers)"
  - phase: 24-03
    provides: "pooled dot sprites (eventMode:static) + chip pool + visible-row cull + CommitGraphPanel scene root"
  - phase: 23-gitgowen-layout-engine
    provides: "Position/Edge DTOs via @/lib/graph/layout"
  - phase: 17-classifier
    provides: "COMMIT_TYPES 11-type taxonomy via @/lib/graph/classifier/types"
provides:
  - "commit-sha.ts: isValidShaParam (7-40 lowercase-hex) + resolveCommitSha(raw, positions) — the SOLE interpreter of the ?c= param (malformed/foreign/ambiguous -> null)"
  - "use-commit-url-state.ts: useCommitUrlState(positions) -> { activeSha, openCommit, closeCommit } via useSearchParams + router.replace(scroll:false)"
  - "commit-drawer-data.ts: parseClassification (guarded JSON.parse) + deriveParents (by parentIndex) + BADGE_COLORS (CSS hex derived from the 24-04 Pixi palette)"
  - "CommitDrawer.tsx: sheet.tsx + useCommitDetail composition — 7 sections + type/domain badges + gated AI explanation + copy-SHA + blob file links"
  - "tooltip-position.ts: computeTooltipPosition (above-right +8px, edge flip + clamp)"
  - "GraphTooltip.tsx: single HTML overlay (commit subject+author+date / chip ref+date variants)"
  - "graph-data DTO: commitMeta += domains/explanation/subject/committedAt; DTO += aiExplanationsEnabled (user-scoped)"
  - "CommitGraphPanel: dot pointertap->openCommit + dot/chip pointerover->tooltip + <CommitDrawer>/<GraphTooltip> wiring"
affects: [24-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Single-interpreter input validation: resolveCommitSha is the ONLY code that reads the raw ?c= value; it can only ever emit a full sha already present in the user-scoped positions set or null (T-24-06-01/03)"
    - "No-raw-HTML-sink XSS defense: every third-party string (message/author/ref/AI/file path) is an escaped React text node; a grep gate asserts zero dangerouslySetInnerHTML across the 4 untrusted-text surfaces (T-24-06-02)"
    - "Reuse over rebuild: CommitDrawer composes the in-repo sheet.tsx (Radix Dialog — Esc/focus-trap native) + useCommitDetail verbatim; zero new npm deps, zero new shadcn blocks, no new fetch path"
    - "Single source of truth for badge colors: drawer BADGE_COLORS (CSS hex) DERIVED from scene/badge-palette (Pixi numbers) so canvas + drawer badges can never drift"
    - "Pooled-object event wiring via WeakSet + __data mutation: dot/chip handlers attached once per pooled object, reading a per-acquire mutated payload — no duplicate listeners across the per-window re-acquire"
    - "HTML overlay as a canvas SIBLING (not child): GraphTooltip lives in a relative wrapper next to the absolute-inset canvas host so React reconciliation never clobbers the imperatively-appended Pixi canvas"

key-files:
  created:
    - src/components/graph/commit-sha.ts
    - src/components/graph/commit-sha.test.ts
    - src/components/graph/use-commit-url-state.ts
    - src/components/graph/commit-drawer-data.ts
    - src/components/graph/commit-drawer-data.test.ts
    - src/components/graph/CommitDrawer.tsx
    - src/components/graph/tooltip-position.ts
    - src/components/graph/tooltip-position.test.ts
    - src/components/graph/GraphTooltip.tsx
    - e2e/graph-drawer.spec.ts
  modified:
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts

key-decisions:
  - "resolveCommitSha exact-match-then-unique-prefix against the user-scoped positions; a foreign-but-valid sha and an ambiguous prefix BOTH return null — the raw ?c= value never reaches useCommitDetail/router/Prisma (T-24-06-01/03)."
  - "URL state uses the in-repo useSearchParams + router.replace(scroll:false) standard, NOT nuqs (present in package.json but with no mounted NuqsAdapter — adopting it would need a new app-root provider; PATTERNS Correction 1)."
  - "Rule 2 — extended the graph-data DTO: commitMeta gained domains/explanation (drawer badges/AI) + subject/committedAt (GRAPH-15/DRAWER-08 tooltips), and the DTO gained aiExplanationsEnabled from a user-scoped UserSettings read. The plan's key_links assumed the panel already held classification domains/explanation + the AI flag, but 24-04's DTO only carried `types`. Added inside the existing ownership gate — no new data path."
  - "Drawer BADGE_COLORS derived from scene/badge-palette Pixi numbers (toHex) rather than a second hardcoded palette — single source of truth, satisfies the fixed-hex behavior test exactly."
  - "GraphTooltip rendered as a sibling of the canvas host (relative wrapper + absolute-inset host) so React children never conflict with the Pixi-appended canvas; tooltip global coords align with the canvas top-left, so cardBounds = {0,0,host.clientWidth,host.clientHeight}."

requirements-completed: [DRAWER-01, DRAWER-02, DRAWER-03, DRAWER-04, DRAWER-05, DRAWER-06, DRAWER-07, DRAWER-08, DRAWER-09, GRAPH-15]

# Metrics
duration: ~15min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 06: Commit Drawer + Hover Tooltips + Validated ?c= Deep-Link Summary

**Turned the rendered GitGowen scene into an inspectable, shareable graph: a validated `?c={sha}` deep-link whose raw value is interpreted ONLY by `resolveCommitSha` (rejecting malformed, foreign-but-valid, and ambiguous shas to `null` so nothing untrusted is ever fetched or routed — the phase's sole attacker-controllable input), a slide-in `CommitDrawer` reusing `sheet.tsx` + `useCommitDetail` with the 7 UI-SPEC sections + semantic type/muted domain badges + gated AI explanation + copy-SHA + v1.1 blob file links, and a single HTML-overlay hover tooltip for commit dots (subject+author+relative date) and ref chips (ref+tip date) — with every third-party string rendered as an escaped React node and zero raw-HTML sinks.**

## Performance
- **Duration:** ~15 min
- **Tasks:** 3 (all autonomous, all `tdd="true"`)
- **Files:** 13 (10 created, 3 modified)

## Accomplishments
- **Task 1 — validated `?c={sha}` url-state (DRAWER-06 / security core):** `commit-sha.ts` exposes two PURE exports (no `next/navigation`, no fetch): `isValidShaParam` (`/^[0-9a-f]{7,40}$/` on lowercased input) and `resolveCommitSha(raw, positions)`, which returns a FULL sha only by exact-then-unique-prefix match against the user-scoped `positions` set, else `null`. Malformed input (markup/traversal/non-hex/over-under-length), a well-formed FOREIGN sha (IDOR defense), and an ambiguous prefix all resolve `null`. `use-commit-url-state.ts` reads `useSearchParams().get("c")`, derives `activeSha` via the resolver, and writes/clears `?c=` with `router.replace(..., { scroll:false })`. The panel wires each pooled dot's `pointertap` to `openCommit(pos.sha)`.
- **Task 2 — CommitDrawer (DRAWER-01..05, 07, 09):** `commit-drawer-data.ts` (pure) supplies guarded `parseClassification`, `deriveParents` (ordered by `parentIndex`), and `BADGE_COLORS` (CSS hex derived from the 24-04 Pixi palette). `CommitDrawer.tsx` composes `sheet.tsx` (`side="right"`, Radix — Esc + focus-trap native) + `useCommitDetail` verbatim and renders the 7 sections: header + copy-SHA (`Copy SHA` → `Copied` ~1.5s), full `whitespace-pre-wrap` message, semantic type + muted domain badges, gated `AI explanation` (only when `aiExplanationsEnabled` AND explanation present), author/committer metadata, clickable parent shas (each opens that commit), additions/deletions/files stats, and changed-file entries linking to `/{owner}/{repo}/blob/{sha}/{filename}` (loading/error copy per UI-SPEC).
- **Task 3 — hover tooltips (GRAPH-15 / DRAWER-08 / D-16):** `tooltip-position.ts` (pure) offsets above-right by 8px and flips/clamps within the card bounds. `GraphTooltip.tsx` renders one HTML overlay (`bg-popover`/`border`/`rounded-[var(--radius)]`) with commit (subject+author+relative date) and chip (ref+tip date) variants, measuring itself before positioning. The panel holds a single `tooltip` state, wires dot `pointerover`→commit tooltip and chip `pointerover`→chip tooltip (WeakSet-guarded so the per-window re-acquire never stacks listeners) and `pointerout`→clear (one tooltip at a time). The overlay is a sibling of the canvas host so React never clobbers the Pixi canvas.
- **Data seam (Rule 2):** threaded `domains`/`explanation`/`subject`/`committedAt` into `commitMeta` and `aiExplanationsEnabled` into the DTO via the existing repoId/userId-scoped reads (no new data path).

## Task Commits
1. **Task 1: validated ?c={sha} url-state + deep-link + dot-tap-to-open** — `8fa96eb` (feat)
2. **Task 2: CommitDrawer with 7 sections + badges + AI explanation + copy-SHA + file links** — `f0d74e3` (feat)
3. **Task 3: HTML-overlay hover tooltips for commit dots + ref chips** — `395c3f7` (feat)

_All three tasks were TDD: the pure security/logic modules (`commit-sha`, `commit-drawer-data`, `tooltip-position`) were written test-first (RED behaviors covering the injection/IDOR/ambiguity and parse/derive/flip cases) then implemented to GREEN, committed together per task (matching the 24-04/24-05 convention). No plan-level TDD gate mode was active._

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Classification domains/explanation + AI flag + tooltip fields threaded through the DTO**
- **Found during:** Task 2 (extended in Task 2's graph-data edit; Task 3 consumes subject/committedAt)
- **Issue:** The plan's `key_links` say the drawer's badges + explanation come from "RSC CommitClassification for activeSha + aiExplanationsEnabled" and the tooltip from the commit's subject/author/date the panel "already holds" — but the 24-04 `GraphCommitMetaDTO` only carried `types` (no `domains`/`explanation`), the DTO had no `aiExplanationsEnabled`, and there was no `subject`/`committedAt`. Without these the drawer can't show domain badges or the AI section, and the GRAPH-15 tooltip can't show subject/date.
- **Fix:** Added `domains`/`explanation`/`subject`/`committedAt` to `commitMeta` (from the existing `commitClassification.findMany` select + the `commitLayout→commit` join extended with `message`/`committedAt`) and `aiExplanationsEnabled` to the DTO (from a new user-scoped `userSettings.findUnique`) — all inside the established ownership gate, adding no new data-fetch path. `graph-data.test.ts` updated (userSettings mock + new commitMeta/aiExplanationsEnabled assertions).
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts, .../__tests__/graph-data.test.ts
- **Commit:** f0d74e3

**2. [Rule 3 - Quality/Blocking] Scene dot + chip hover/tap events wired at execution time**
- **Found during:** Tasks 1 & 3
- **Issue:** The plan assumed the scene's dot `pointertap`/`pointerover` and chip `pointerover` callbacks were "established by 24-03/24-04". They were not — the pooled dots/chips carried `eventMode:"static"` but no handlers were attached anywhere (24-04 explicitly left "hover/tooltip wiring is 24-06"). 
- **Fix:** Attached the tap/hover handlers in the panel's scene effect: dots via the cull `acquire` (WeakSet-guarded, `__sha` mutated per acquire), chips via a `wireChipHover` helper in `renderDecorations` (WeakSet-guarded, `__tip` mutated per render). Both read the latest callback through a ref so the Pixi scene never remounts when the router/tooltip closures change.
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
- **Commits:** 8fa96eb (dot tap), 395c3f7 (dot + chip hover)

**Total deviations:** 2 (1 missing-critical data path, 1 event-wiring gap the plan mis-attributed to prior waves). No architectural changes; zero new npm deps, zero shadcn blocks, schema read-only.

## Verification
- `npm run test -- commit-sha.test.ts commit-drawer-data.test.ts tooltip-position.test.ts` — **28/28 green** (sha validate/resolve 16 incl. injection/traversal/foreign-valid/ambiguous → null; classification parse + parents derive + badge colors 8; tooltip position/flip/clamp 4). RED-first per TDD.
- `npx vitest run src/components/graph "src/app/(viewer)/[owner]/[repo]/graph"` — **104/104 green** (76 prior + 28 new; the jsdom `getContext()` lines are pre-existing Pixi noise, not failures; graph-data 4/4 with the new domains/explanation/subject/committedAt/aiExplanationsEnabled assertions).
- `! grep -rn "dangerouslySetInnerHTML" CommitDrawer.tsx GraphTooltip.tsx commit-drawer-data.ts tooltip-position.ts` — **zero matches** (T-24-06-02 output-encoding gate).
- `npx tsc --noEmit` — **clean (exit 0)**: the panel wiring (url-state, drawer props, tooltip state, Pixi FederatedPointerEvent handlers), the extended DTO, and the new modules type-check against the wave 2-4 seams + `useCommitDetail` + Phase 23 layout types.
- `npx eslint` on every 24-06 file — **clean (exit 0)**.
- `e2e/graph-drawer.spec.ts` (Playwright) authored — deep-link `?c={sha}` opens on load, Esc closes, copy-SHA flips, and malformed `?c=<script>` opens no drawer + fires no `/api/github/commits` request (T-24-06-01). **Execution deferred to 24-07 UAT** (needs the dev server + seeded auth session + a running Chromium), consistent with the plan's testability boundary (the fast gate is the pure modules; the round-trip is the 24-07 proof).
- Manual/UAT (deferred to 24-07): full canvas hit-testing for hover tooltips + the click→drawer→URL round-trip over a real synced repo across themes; AI-explanation gating with `enableAiExplanations` toggled.

## Deferred Issues
- **Pre-existing eslint error in unmodified `use-pixi-app.ts:34`** (`react-hooks/refs`, a 24-01 file already logged to `deferred-items.md`) — out of scope; every 24-06 file lints clean.
- **`e2e/graph-drawer.spec.ts` not executed in this run** — deferred to the 24-07 UAT phase (no dev server / seeded session / browser available to the executor). The spec is authored and ready to run.

## Known Stubs
None. The drawer fetches real commit detail via the existing `useCommitDetail` route, renders real threaded RSC classification (types/domains/explanation) + the real `enableAiExplanations` setting, and links real changed files to the existing v1.1 blob viewer. Tooltips render real threaded subject/author/committedAt. The `?c=` resolver operates only on the real user-scoped positions.

## Threat Flags
None. No new network endpoint — the drawer reuses the existing authenticated, `withGitHubSession`-scoped `/api/github/commits/[sha]` route via `useCommitDetail`, and only ever with a full sha resolved from the userId-scoped `positions` (T-24-06-03 IDOR defense-in-depth). The only attacker-controllable input (`?c=`) is charset/length-validated and whitelist-resolved before any use, never leaving `resolveCommitSha` (T-24-06-01). Every third-party string is an escaped React text node — grep gate confirms zero `dangerouslySetInnerHTML` across the drawer/tooltip/helper surfaces (T-24-06-02). Zero npm deps, zero shadcn blocks, schema read-only.

## Self-Check: PASSED
All 10 created files exist on disk; all 3 task commits (8fa96eb, f0d74e3, 395c3f7) are present in the git log.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
