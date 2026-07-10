---
phase: 24-gitgowen-graph-ui
plan: 04
subsystem: ui
tags: [pixi, webgl, chips, avatars, badges, semantic-zoom, virtualization, ssrf, dedupe, ghosting]

# Dependency graph
requires:
  - phase: 24-03
    provides: "scene/scene-math (laneX/rowY/defaultBranchDisplayLane/window math), scene/dots (pooled tint sprites), scene/edges (bezier strokes), theme-colors (readLaneColors/laneColorFor), use-viewport-cull (MAX_LIVE=500 pool), CommitGraphPanel scene root"
  - phase: 23-gitgowen-layout-engine
    provides: "Position/Edge + LAYOUT_SPACING via @/lib/graph/layout"
  - phase: 17-classifier
    provides: "COMMIT_TYPES 11-type taxonomy via @/lib/graph/classifier/types"
provides:
  - "scene/scene-math.ts: sanitizeChipLabel (control-char/length guard) + DASH_PATTERN/splitPolylineIntoDashes (Pixi-free dash geometry) + visiblePrimitivesForScale (D-17 fade bands)"
  - "scene/chips.ts: pooled rounded-rect branch chips (lane color) + pointed-notch tag chips (muted) — shape-distinct (GRAPH-06/07)"
  - "scene/avatar-url.ts: AVATAR_HOST allowlist + avatarUrlFor + isAllowedAvatarUrl + initialsFor (SSRF guard, GRAPH-09)"
  - "scene/avatars.ts: createAvatarLayer — deduped lazy avatars via Map<login,Texture> + initials fallback"
  - "scene/badge-palette.ts: BADGE_COLORS (11 fixed theme-independent hexes) + badgeColorForType + primaryType (GRAPH-10/D-13)"
  - "scene/badges.ts: createBadgePool + renderTypeBadge inline pill"
  - "scene/edges.ts: dashed unreachable ghost strokes (D-09)"
  - "graph-data DTO: branches/tags/commitMeta threaded (repoId-scoped) for chips/avatars/badges"
  - "CommitGraphPanel: windowed pooled decoration layers + semantic-zoom visibility + showUnreachable ghost capability (GRAPH-14)"
affects: [24-05, 24-06, 24-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pixi-free/Pixi split for jsdom testability: sanitizeChipLabel/dash geom/band math in scene-math, host allowlist in avatar-url, palette+parse in badge-palette — Pixi modules type-checked + human-checked (RESEARCH Pitfall 5)"
    - "Host-allowlist SSRF guard: avatar URL hard-constructed from authorLogin (URL-encoded), isAllowedAvatarUrl (https + strict hostname equality) gates every Assets.load (T-24-04-01)"
    - "Deduped lazy textures: Map<login, Promise<Texture>> loads each author once, only for visible commits; token guard invalidates stale loads on pool reuse"
    - "Semantic-zoom bands as the ≤500-object lever: visiblePrimitivesForScale toggles whole decoration-container visible/alpha per zoom (not per-frame recreation) — avatars+badges fade [0.55,0.60] then chips [0.30,0.35]"
    - "Windowed decoration pooling: chip/avatar/badge pools releaseAll + re-render only when the 24-03 visible-row window changes"
    - "Canvas label safety: all ref text passes sanitizeChipLabel and is rendered ONLY as Pixi Text, never a DOM sink (T-24-04-02)"

key-files:
  created:
    - src/components/graph/scene/chips.ts
    - src/components/graph/scene/avatar-url.ts
    - src/components/graph/scene/avatar-url.test.ts
    - src/components/graph/scene/avatars.ts
    - src/components/graph/scene/badge-palette.ts
    - src/components/graph/scene/badge-palette.test.ts
    - src/components/graph/scene/badges.ts
  modified:
    - src/components/graph/scene/scene-math.ts
    - src/components/graph/scene/scene-math.test.ts
    - src/components/graph/scene/edges.ts
    - src/components/graph/theme-colors.ts
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts

key-decisions:
  - "Extended the graph-data DTO with branches/tags/commitMeta (author + raw classification types) — the plan's key_links ASSUMED the panel already received this ref/author/classification data, but the 24-03 DTO only carried positions/edges/laneCount/defaultBranchHeadSha. Added as repoId-scoped reads inside the existing loadGraphData ownership gate (no new data path, T-24-03-04). Rule 2."
  - "Replaced the 24-03 branch.findFirst({isDefault}) with branch.findMany and derived defaultBranchHeadSha from the isDefault row — the chips need ALL branches anyway, so one query serves both GRAPH-06 and GRAPH-08."
  - "sanitizeChipLabel strips control chars by code-point iteration (code <= 0x1F || 0x7F–0x9F) rather than a literal-control-char regex — avoids embedding raw control bytes in source and needs no eslint no-control-regex disable."
  - "Decorations placed in a right-of-lanes column (avatars/badges at laneX(laneCount)+gap; chips float +10 from their dot per UI-SPEC). Exact pixel placement is a visual detail deferred to 24-07 UAT (WebGL not jsdom-testable)."
  - "showUnreachable is a real prop (default false), not just wired: when true, renderable includes ghosts, placeDot applies alpha 0.35, edges dash, and chips/avatars/badges render with ghost styling — so the 24-05 toolbar toggle only has to flip the prop; dots keep eventMode:static for D-10 hittability."
  - "Added readThemeColor(name) to theme-colors so tag/branch chips read --muted/--border/--foreground/--muted-foreground from the SAME single CSS source as the lanes (re-themes in place)."

requirements-completed: [GRAPH-06, GRAPH-07, GRAPH-09, GRAPH-10, GRAPH-14]

# Metrics
duration: ~15min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 04: GitGowen Scene Decoration (chips, avatars, badges, semantic zoom, ghosting) Summary

**Decorated the 24-03 core scene with lane-colored branch chips + shape-distinct pointed-notch tag chips, deduped host-allowlisted lazy author avatars with initials fallback, and inline theme-independent 11-type classification badges — then closed GRAPH-14 with D-17 semantic-zoom fade bands that drop avatars+badges then all chips out of the live set as you zoom out, plus a default-hidden `showUnreachable` capability that reveals ghosted (alpha 0.35 + dashed) rewritten-history commits.**

## Performance
- **Duration:** ~15 min
- **Tasks:** 3 (all autonomous, all `tdd="true"`)
- **Files:** 14 code files (7 created, 7 modified)

## Accomplishments
- **GRAPH-06 / GRAPH-07 — ref chips (`scene/chips.ts` + `sanitizeChipLabel`):** pooled `renderBranchChip` draws a rounded rectangle (r4) in lane color `L` (fill L@15%, border L, `--foreground` label) floating right of the branch HEAD dot; `renderTagChip` draws a SHAPE-DISTINCT left-notch polygon in the muted family (`--muted`@15% / `--border` / `--muted-foreground`) so GRAPH-07 holds without color (D-14). Every label passes `sanitizeChipLabel` (control-char strip + length cap, T-24-04-02) and renders only as Pixi `Text`.
- **GRAPH-09 — avatars (`scene/avatar-url.ts` + `scene/avatars.ts`):** `avatarUrlFor` hard-constructs `https://avatars.githubusercontent.com/{encodeURIComponent(login)}?s=32`; `isAllowedAvatarUrl` accepts ONLY `https:` + strict hostname equality (rejects suffix spoof `…githubusercontent.com.evil.com`, `http:`, `javascript:`, malformed). `createAvatarLayer` loads each login AT MOST ONCE via `Map<login, Promise<Texture>>`, only for visible commits, asserting the allowlist before `Assets.load`; a null login / disallowed URL / failed load degrades to `initialsFor(authorName)` over an `L`-tinted circle. A per-object token guards against a stale load resolving onto a reused pool slot.
- **GRAPH-10 / D-13 — badges (`scene/badge-palette.ts` + `scene/badges.ts`):** `BADGE_COLORS` pins the 11 `COMMIT_TYPES` to their fixed UI-SPEC hexes (theme-independent — keys asserted to equal `COMMIT_TYPES` exactly); `primaryType` safely parses `CommitClassification.types`; `renderTypeBadge` draws a pooled inline pill (filter-chips `color+"40"`/`color+"10"` idiom).
- **GRAPH-14 / D-17 — semantic zoom (`visiblePrimitivesForScale` + panel):** dots/strokes always 1; avatars+badges ramp over ~[0.55,0.60], chips over ~[0.30,0.35]. The panel's `zoomed` handler toggles each decoration container's `visible`/`alpha` (not per-frame recreation), so zooming out drops the live decoration objects back toward dots+strokes only — the ≤500-object lever.
- **D-08/D-09/D-10 — unreachable ghosting (`scene/edges.ts` + panel):** `renderEdges` now samples an unreachable edge's bezier and strokes it dashed (`splitPolylineIntoDashes` over `DASH_PATTERN`, Pixi v8 has no native dash) at alpha 0.35, gated by `showUnreachable`. The panel's `showUnreachable` prop (default false) includes ghost positions in the cull + renders chips/avatars/badges with ghost styling; dots keep `eventMode:"static"` for D-10 hittability.
- **Data seam (`graph-data.ts`):** threaded `branches`/`tags`/`commitMeta` (author login/name + raw classification types) through the DTO via repoId-scoped `findMany` reads inside the existing ownership gate.

## Task Commits
1. **Task 1: Branch + tag chips with shape distinction and label safety (GRAPH-06/07)** — `533568e` (feat)
2. **Task 2: Deduped lazy author avatars with initials fallback + host allowlist (GRAPH-09)** — `da21969` (feat)
3. **Task 3: 11-type badges + semantic-zoom bands + unreachable ghosting (GRAPH-10/14, D-09/13/17)** — `4f9495e` (feat)

_All three tasks were TDD: RED (failing pure tests) → GREEN (implementation) committed together per task. No plan-level TDD gate mode was active._

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Ref / author / classification data threaded through the DTO**
- **Found during:** Task 3
- **Issue:** The plan's `key_links` assumed `CommitGraphPanel` already received `Branch`/`GitTag`/`Commit(authorLogin/authorName)`/`CommitClassification` props, but the 24-03 `GraphDataDTO` only carried `positions`/`edges`/`laneCount`/`defaultBranchHeadSha`. Without this data, GRAPH-06/07/09/10 cannot render.
- **Fix:** Added `branches`, `tags`, and `commitMeta` (per-sha `authorLogin`/`authorName`/`types`) to the DTO, populated by repoId-scoped `branch.findMany` / `gitTag.findMany` / `commitClassification.findMany` and the existing `commitLayout` join (extended to select author fields) — all inside the established ownership gate, adding no new data-fetch path (T-24-03-04). Replaced the 24-03 `branch.findFirst({isDefault})` with `findMany` and derived `defaultBranchHeadSha` from the `isDefault` row.
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts, .../__tests__/graph-data.test.ts
- **Commit:** 4f9495e

**2. [Rule 3 - Blocking] Chip theme-token reader added to theme-colors**
- **Found during:** Task 1
- **Issue:** Tag/branch chips need `--foreground`/`--muted`/`--border`/`--muted-foreground` as Pixi tint numbers, but `theme-colors.ts` only exposed lane colors (`readLaneColors`).
- **Fix:** Added `readThemeColor(name)` (reuses the same `cssColorToNumber` oklch→hex normalization + fallback) so chip colors come from the SAME single CSS source and re-theme in place.
- **Files modified:** src/components/graph/theme-colors.ts
- **Commit:** 533568e

**Total deviations:** 2 (1 missing-critical data path, 1 blocking helper). No architectural changes; no scope creep beyond what GRAPH-06/07/09/10 required.

## Verification
- `npx vitest run src/components/graph/scene` — **39/39 green** (scene-math 27 incl. sanitizeChipLabel/dash/bands, avatar-url 8, badge-palette 10 — note some counts overlap across suites; full scene dir 3 files pass).
- `npx vitest run src/components/graph "src/app/(viewer)/.../graph"` — **56/56 green** (adds theme-colors, use-viewport-cull, use-graph-layout, graph-data 4/4 with the new ref/author/classification assertions).
- `npx tsc --noEmit` — **clean (exit 0)** — panel + extended edges + new scene modules type-check against the 24-03 seams, Phase 23 layout types, and the Phase 17 classifier taxonomy.
- `npx eslint` on every 24-04 file (scene modules + panel + graph-data) — **clean (exit 0)**; no Pixi/React import leaks into `src/lib/graph/layout/`.
- Manual/UAT (deferred to 24-07, RESEARCH Pitfall 5): WebGL visual pass — branch vs tag chip shape distinction, deduped avatars + initials fallback (one network request per login, all to avatars.githubusercontent.com), theme-independent badge colors across all 6 themes, semantic-zoom fade order keeping ≤500 live objects while panning a 2k+/10k repo, and default-hidden ghosted (alpha 0.35 + dashed) unreachable commits.

## Deferred Issues
- **Pre-existing eslint error in unmodified `use-pixi-app.ts:34`** (`react-hooks/refs`: "Cannot update ref during render" — a 24-01 file, already logged to `deferred-items.md` by 24-03). Out of scope for 24-04; every 24-04 file lints clean.
- **Decoration pixel placement** (avatar/badge column offsets, chip anchoring vs. dot overlap on dense rows) is a first-pass layout; visual refinement is part of the 24-07 real-repo UAT (WebGL not jsdom-testable).

## Known Stubs
None. Chips/avatars/badges render real threaded RSC data (branches, tags, author identity, classification types) joined by sha. Unreachable ghosts are intentionally hidden by default (D-08) with the reveal path fully implemented behind the `showUnreachable` prop for the 24-05 toolbar toggle. Tooltips/drawer (HTML overlay) remain scoped to 24-06 as planned.

## Threat Flags
None. No new network endpoint beyond the public, host-allowlisted avatar CDN (T-24-04-01, mitigated: `avatarUrlFor` + `isAllowedAvatarUrl` strict-hostname gate before any `Assets.load`, deduped + lazy). No HTML/DOM sink introduced — all ref/author text is Pixi `Text` guarded by `sanitizeChipLabel` (T-24-04-02). The added branch/tag/classification reads stay inside the existing repoId ownership scope (T-24-04-04), and no npm dependency was added (avatars reuse Pixi's own `Assets` loader).

## Self-Check: PASSED
All 7 created files exist on disk; all 3 task commits (533568e, da21969, 4f9495e) are present in the git log.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
