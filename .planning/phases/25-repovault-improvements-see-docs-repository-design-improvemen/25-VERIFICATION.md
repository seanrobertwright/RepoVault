---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
verified: 2026-07-10T12:30:00Z
status: gaps_found
score: 12/13 must-haves verified
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "Coverage completeness — no body page-title app-wide still carries the standing neon-glow / oversized-cyan idiom (25-06-PLAN.md's own declared must-have)"
    status: failed
    reason: "src/app/(dashboard)/projects/projects-client.tsx (the Projects list page, a primary sidebar nav destination between navItemsBefore and navItemsAfter) still renders its <h1> with the pre-phase idiom: text-3xl font-bold + inline style={{ textShadow: \"var(--glow-muted)\" }}. This is exactly the standing-glow + oversized-cyan-title pattern D-01/D-02 set out to remove, and it is the exact 'silent screen drop' 25-06-PLAN.md's must_haves explicitly warned against ('NO body page-title in src/ still carries the standing neon-glow / oversized-cyan idiom ... applied app-wide with no silent screen drop'). 25-06-SUMMARY.md's own 'Out-of-Scope Observations' section discovered and named this file during execution but explicitly did not fix it, describing it as 'left for their owning plans' — but no Phase 25 plan (25-01 through 25-06) lists projects-client.tsx in its files_modified or must_haves.artifacts. It is an orphaned file: flagged, but unowned and unfixed."
    artifacts:
      - path: "src/app/(dashboard)/projects/projects-client.tsx"
        issue: "Line 89-94: <h1> retains text-3xl font-bold text-foreground with inline style={{ textShadow: \"var(--glow-muted)\" }} — unchanged from the pre-Phase-25 idiom; no plan owns this file."
    missing:
      - "Either a follow-up plan/task that applies the established calm-title treatment (text-2xl font-semibold text-foreground tracking-tight, no inline textShadow) to projects-client.tsx's <h1>, OR an explicit, recorded scope decision that the Projects list page is intentionally excluded from D-01/D-02 (in which case 25-06-PLAN.md's 'app-wide, no silent screen drop' must-have text should be corrected to reflect that exclusion)."
---

# Phase 25: RepoVault Improvements (July 2026 Design Review) Verification Report

**Phase Goal:** Implement the July 2026 RepoVault Design Review — dial back cyberpunk intensity and restore information hierarchy across Dashboard, Scout, Compare, Collections, and Settings via 7 prioritized presentation-layer refinements (glow defaults, page-title typography, dashboard stat layout, empty states, semantic color, repo-card stabilization, issues-pill treatment), without touching the six-theme system or the Tron identity.

**Verified:** 2026-07-10T12:30:00Z
**Status:** gaps_found
**Re-verification:** No — initial verification

**Note on requirement traceability:** Phase 25 has no phase-specific IDs in `.planning/REQUIREMENTS.md` (grep for `Phase 25` / `25-repovault` returns nothing) — this phase is scoped by design-review decisions D-01 through D-07 recorded in `25-CONTEXT.md` and each plan's `must_haves`/`coverage` frontmatter, per the phase's stated methodology. No orphaned-requirement check applies.

**Note on concurrent phase-24 work:** Per instructions, `src/components/graph`, `src/app/(viewer)`, `src/lib/graph`, and `src/components/github-viewer` were excluded from this verification — those belong to the concurrently-landing GitGowen graph phase, not Phase 25.

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | D-01: New devices default to Light glow; stored preferences preserved | ✓ VERIFIED | `glow-provider.tsx:39` `defaultLevel = "light"`; `layout.tsx:46` FOUC script `\|\|'light'` (theme segment `\|\|'tron'` untouched); `glow-provider.test.tsx` 3/3 passing (new-device default, stored-value preservation, explicit override) |
| 2 | D-01: Standing box-glow / body-text-icon drop-shadows removed from cards/counters (hover-only glow retained) | ✓ VERIFIED | `repo-card.tsx` card root: `hover:shadow-[var(--glow)]` only, no standing `shadow-[var(--glow-muted)]`; zero `drop-shadow-*` utilities in the file (grep confirms); `stats-bar.tsx` has no per-item glow/shadow |
| 3 | D-02: Global `h1, h2` rule no longer forces Orbitron + uppercase; headings inherit body sans (Rajdhani) | ✓ VERIFIED | `globals.css:345-347` — `h1, h2 { letter-spacing: 0.01em; }` only, no `font-family`/`text-transform`; `--font-heading` token (line 325) and `.readme-h1`/`.readme-h2` (lines 394-407) unchanged |
| 4 | D-02: Orbitron pixel face retained explicitly on the sidebar logo wordmark only | ✓ VERIFIED | `sidebar.tsx:384` — wordmark `<span>` carries `font-[family-name:var(--font-heading)]` |
| 5 | D-03: Seven-card stat wall replaced by one neutral display-only summary strip; repo grid leads | ✓ VERIFIED | `stats-bar.tsx` — single flex strip (`repos · starred · forked · owned · languages · ✦ AI matches`), neutral `text-foreground`/`text-muted-foreground` tokens, no per-count colors, no `<select>`, no toggle buttons; `dashboard-client.tsx` renders `<StatsBar>` (line 466) above the search/filter row (474+) and repo grid (541) |
| 6 | D-03: Language + owned/starred/forked filters relocated to the search row, not orphaned | ✓ VERIFIED (wiring) | `dashboard-client.tsx` — `handleToggleOwned/Starred/Forked` (355-384) and `handleLanguageChange` (385) are referenced by search-row chip buttons (481-500) and `DropdownSelect` (503-515); `StatsBar` call (466-471) passes only display props. Runtime click-through filtering behavior is a human-verification item (see below) |
| 7 | D-04: Shared `EmptyState` exists and is wired into Compare (locked copy) and Collections | ✓ VERIFIED | `empty-state.tsx` — icon/title/description/primaryAction/optional secondaryAction, built on shadcn `Button`; `compare-client.tsx:379-392` — exact locked copy ("Compare repos side by side" / "Stack up to 4 on stars, forks, activity and language. Pick your first two to begin."), `[Add a repo]` → `handleFocusRepoSelector`, `[Use last comparison]` conditionally rendered on `savedComparisons.length > 0` → `handleLoadComparison(savedComparisons[0])`; `collections-client.tsx` — `FolderPlus` icon, `[New Collection]` → `setModalOpen(true)` |
| 8 | D-05: Dashboard + repo-card category colors neutralized; genuine warning (red)/success (green) preserved | ✓ VERIFIED | `stats-bar.tsx` — no `var(--destructive)`/`var(--ring)` on counts; forks-behind block (82-89) still `border-destructive`/`text-destructive`. `repo-card.tsx` — `sourceConfig` uses `NEUTRAL = var(--muted-foreground)` for all sources; Star/Fork icons `text-muted-foreground` (167,173); forks-behind red (`text-destructive` + `Skull`, 194-205) and "Up to date" `text-green-500` (206-209) preserved |
| 9 | D-06: Repo cards equal-height — 2-line clamp + italic "No description" fallback, ≤3 tags + "+N" single row, bottom-pinned stats | ✓ VERIFIED | `repo-card.tsx:117-126` description always renders (real `line-clamp-2` or `italic text-muted-foreground/60` fallback); `128-150` tags `flex flex-nowrap overflow-hidden` `.slice(0,3)` + `+N`, chips `shrink-0 whitespace-nowrap`; `153` footer `mt-auto`; 9/9 `repo-card.test.tsx` passing |
| 10 | D-07: "3 Issues" pill resolved as the Next.js dev overlay, repositioned via `devIndicators` (dev-only, no production impact) | ✓ VERIFIED | `next.config.ts:24-26` `devIndicators: { position: "bottom-right" }` with explanatory comment; `next-config.test.ts` passing; `npm run build` succeeds (overlay is dev-only, absent from build output) |
| 11 | D-07: Notification badge de-alarmed to theme accent; theme-switcher dots + AI-status green preserved (scope fence) | ✓ VERIFIED | `notification-bell.tsx:48` badge `bg-primary text-primary-foreground` (no longer `bg-destructive`); `theme-switcher.tsx` last touched in phase 10 (git log), zero diff in Phase 25 commit range |
| 12 | Scope fence: six-theme system and Tron/Orbitron logo identity untouched | ✓ VERIFIED | `theme-provider.tsx` `THEMES` array unchanged — 6 themes present (tron, ares, clu, athena, aphrodite, poseidon); `theme-switcher.tsx` untouched (no Phase-25 commit touches it); sidebar SVG logo mask + explicit Orbitron wordmark preserved (see #4) |
| 13 | Coverage completeness: no body page-title app-wide still carries the standing-glow/oversized-cyan idiom (25-06's own declared must-have) | ✗ FAILED | `src/app/(dashboard)/projects/projects-client.tsx:89-94` — `<h1 className="text-3xl font-bold text-foreground tracking-tight" style={{ textShadow: "var(--glow-muted)" }}>Projects</h1>` still carries the standing glow + oversized-bold idiom. Projects is a primary sidebar nav item (`sidebar.tsx` renders a dedicated Projects section). No Phase 25 plan lists this file. See gap detail below. |

**Score:** 12/13 truths verified (1 failed — coverage-completeness gap on an unowned file)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/providers/glow-provider.tsx` | Light default, stored preference wins | ✓ VERIFIED | Line 39 `defaultLevel = "light"` |
| `src/app/layout.tsx` | FOUC script Light default | ✓ VERIFIED | Line 46 `\|\|'light'` |
| `src/app/globals.css` | Scoped `h1,h2` rule | ✓ VERIFIED | Lines 341-347 |
| `src/components/layout/sidebar.tsx` | Wordmark keeps Orbitron | ✓ VERIFIED | Line 384 |
| `src/components/dashboard/stats-bar.tsx` | Neutral display-only strip | ✓ VERIFIED | Full rewrite confirmed |
| `src/app/(dashboard)/dashboard-client.tsx` | Filters relocated, title calmed | ✓ VERIFIED | Lines 355-522 |
| `src/components/dashboard/repo-card.tsx` | Equal-height, de-glow, neutral color | ✓ VERIFIED | Full file read |
| `src/components/ui/empty-state.tsx` | Shared EmptyState component | ✓ VERIFIED | New file, matches spec |
| `src/app/(dashboard)/compare/compare-client.tsx` | EmptyState wired, title calm | ✓ VERIFIED | Lines 243-244, 379-392 |
| `src/app/(dashboard)/collections/collections-client.tsx` | EmptyState wired, title calm | ✓ VERIFIED | Lines 62-86 |
| `next.config.ts` | `devIndicators` config | ✓ VERIFIED | Lines 24-26 |
| `src/components/notifications/notification-bell.tsx` | De-alarmed badge | ✓ VERIFIED | Line 48 |
| Seven 25-06-owned title files | De-glowed, calm titles | ✓ VERIFIED | All grep assertions return zero matches |
| `src/app/(dashboard)/projects/projects-client.tsx` | (implicitly, per 25-06's "app-wide" must-have) de-glowed, calm title | ✗ NOT ADDRESSED | Still standing-glow + oversized-bold; unowned by any plan |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `glow-provider.tsx` defaultLevel | `layout.tsx` FOUC script | Coupled-default pattern | ✓ WIRED | Both read `'light'`; no split baseline |
| `dashboard-client.tsx` search-row chips | `handleToggleOwned/Starred/Forked` | onClick handlers | ✓ WIRED | Handlers still referenced (355-384 defined, 482-484 invoked) |
| `dashboard-client.tsx` `DropdownSelect` | `handleLanguageChange` | onChange | ✓ WIRED | Line 512 |
| `compare-client.tsx` EmptyState primaryAction | `RepoSelector` focus | ref + querySelector | ✓ WIRED | `handleFocusRepoSelector` present and passed as onClick |
| `compare-client.tsx` EmptyState secondaryAction | `handleLoadComparison` | conditional render | ✓ WIRED | `savedComparisons.length > 0` guard confirmed |
| `collections-client.tsx` EmptyState primaryAction | `CreateCollectionModal` | `setModalOpen(true)` | ✓ WIRED | Modal already existed, reused |
| `next.config.ts` devIndicators | production build | config only, dev-only overlay | ✓ WIRED | `npm run build` succeeds; overlay confirmed dev-only by Next.js semantics + config test |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Phase-25 unit/component test suites pass | `npx vitest run glow-provider.test.tsx stats-bar.test.tsx repo-card.test.tsx empty-state.test.tsx next-config.test.ts` | 5 files / 22 tests passed | ✓ PASS |
| Full project test suite passes (single run) | `npm test -- --run` | 90 files / 489 tests passed | ✓ PASS |
| TypeScript compiles clean | `npm run type-check` | No errors | ✓ PASS |
| Production build succeeds | `npm run build` | All routes compiled, incl. `/`, `/compare`, `/collections`, `/settings`, `/scout`, `/projects` | ✓ PASS |
| App-wide grep for the pre-phase glow/title idiom | `grep -rn "textShadow.*primary\|text-3xl font-bold text-primary" src/` | Zero matches | ✓ PASS (but see gap: `projects-client.tsx` uses a variant idiom — `text-foreground` + `var(--glow-muted)` — that this specific pattern does not catch) |
| Six-theme system intact | Read `theme-provider.tsx` THEMES array | 6 entries: tron, ares, clu, athena, aphrodite, poseidon | ✓ PASS |
| Scope-fence files untouched by Phase 25 commits | `git log` on `theme-switcher.tsx` | Last touched in Phase 10, zero Phase-25 commits | ✓ PASS |
| All 16 documented task commit hashes exist in history | `git cat-file -e <hash>` × 16 | All present | ✓ PASS |

### Anti-Patterns Found

No `TBD`/`FIXME`/`XXX` debt markers in any Phase-25-modified file (18 files scanned).

The following pre-existing/advisory findings from `25-REVIEW.md` were spot-checked and confirmed still present. None block the D-01–D-07 truths above (they are quality/consistency findings outside the locked decisions' literal scope — category-counter colors and card/repo semantics, not every decorative use of `destructive`), but they partially undercut the phase's own stated color-semantics premise and are worth tracking:

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src/app/(dashboard)/collections/collections-client.tsx` | 71 | `bg-destructive/15 border-destructive/40 text-destructive` on the **"New Collection"** create button | ⚠️ Warning | Non-destructive create action styled as danger; dilutes the D-05 red=warning-only signal (confirmed still present; from `25-REVIEW.md` WR-01) |
| `src/components/scout/scout-chat.tsx` | 309, 311, 314, 388, 508 | `border-destructive/*` / `bg-destructive/*` on Scout's "New Chat" button and chat chrome | ⚠️ Warning | Same dilution pattern (WR-01, not independently re-verified line-by-line here — carried from REVIEW.md, out of this phase's file-modification set) |
| `src/app/globals.css` | 272 | `[data-glow="heavy"]` `--glow-pulse-peak` alpha `1.21` (out of valid 0–1 range, silently clamped by the browser) | ℹ️ Info | Confirmed still present; pre-existing/unrelated to the 7 D-NN findings, dead value (WR-04) |
| `src/components/dashboard/repo-card.tsx` | 85 | `onKeyDown` Space activation without `preventDefault` | ℹ️ Info | Pre-existing a11y defect on a D-06-restyled surface (WR-03), not part of D-06's acceptance criteria |

### Requirements Coverage

Not applicable — no `REQUIREMENTS.md` entries map to Phase 25 (confirmed via grep; this phase is scoped entirely by `25-CONTEXT.md` decisions D-01–D-07 per the phase's own methodology note). No orphaned requirements to report.

### Human Verification Required

The following are visual/aesthetic and runtime-interaction confirmations that grep/type-check cannot fully settle (harvested from each plan's `<human-check>` blocks and each SUMMARY's `human_judgment: true` coverage items). Automated evidence (source assertions, passing tests, clean build) supports all of them; a human should still eyeball the live app to close the loop.

### 1. App-wide typography calm-down (D-01/D-02)

**Test:** Load Dashboard, Scout, Compare, Collections, Settings, Trending, All Repos, a Collection detail, a Project detail.
**Expected:** Every page title renders as calm sentence-case Rajdhani sans (`text-foreground`, no cyan glow) at the established `text-2xl font-semibold` (or Scout's compact `text-lg` header) size; the sidebar "RepoVault" wordmark still renders in the Orbitron pixel face; README headings are unaffected.
**Why human:** Font-face rendering, glow removal, and "calmer" sizing are visual judgments source-grep can confirm the intent of but not the rendered result.

### 2. Dashboard summary strip + filter parity

**Test:** On the Dashboard, confirm the summary strip (`129 repos · 44 starred · ...` style) renders above the repo grid, and that clicking the Owned/Starred/Forked chips and selecting a language in the search row actually filters the visible repo cards.
**Expected:** Grid leads visually below one quiet strip; filter chips/dropdown produce the same filtering behavior the old stat-card toggles provided.
**Why human:** Source/type-check confirm the handlers are wired (not orphaned), but end-to-end click-through filtering is a runtime behavior.

### 3. Compare and Collections empty states

**Test:** Visit `/compare` with no repos selected (confirm `[Add a repo]` focuses the repo selector, and `[Use last comparison]` only appears with a saved comparison and loads it); visit `/collections` with none created (confirm `[New Collection]` opens the creation modal).
**Expected:** Purposeful cards with working actions, matching the locked review copy on Compare.
**Why human:** Focus/scroll behavior and modal-open runtime effects are best confirmed live.

### 4. Repo card equal-height + de-glow + neutral color

**Test:** View a dashboard row containing cards with varying tag counts / description lengths / fork status.
**Expected:** All cards in the row are visibly equal height; cards show only a subtle hover glow (no standing neon); Star/Fork counts read neutral; forks-behind (red) and up-to-date (green) still stand out.
**Why human:** Visual equal-height alignment and "subtle glow" are aesthetic judgments.

### 5. Dev-overlay reposition + notification badge

**Test:** Run `npm run dev` and confirm the "N Issues" overlay is no longer under the bottom-left nav; confirm the notification unread badge reads as an accent count rather than an alarm; confirm the six-theme switcher dots and the AI-status "connected" pill are visually unchanged.
**Expected:** Overlay moved to bottom-right (or absent); badge no longer alarm-red; scope-fence elements untouched.
**Why human:** Dev-only runtime overlay position and color "feel" require a live dev server.

### Gaps Summary

Six of six plans (25-01 through 25-06) executed their stated tasks, and 12 of 13 derived observable truths are backed by source evidence, passing unit/component tests (22/22 phase-specific + 489/489 full suite), a clean `type-check`, and a successful production `build`. The six-theme system and the Tron/Orbitron logo identity scope fences held — verified independently at the code level, not just by SUMMARY claim.

**The one gap:** `25-06-PLAN.md` set itself a stronger bar than the other five plans — its own `must_haves.truths` explicitly claims "NO body page-title in src/ still carries the standing neon-glow / oversized-cyan idiom ... applied app-wide with no silent screen drop." That claim is false: `src/app/(dashboard)/projects/projects-client.tsx`, a primary sidebar-nav destination, still renders its `<h1>` with `text-3xl font-bold` and an inline `textShadow: "var(--glow-muted)"` — the exact idiom the phase set out to retire. `25-06-SUMMARY.md` itself discovered and named this file mid-execution ("Out-of-Scope Observations") but did not fix it and incorrectly attributed it to "their owning plans" — no plan owns it. Because the top-level phase goal names only Dashboard/Scout/Compare/Collections/Settings, this does not block those five screens' truths (all independently verified above), but it is a real, demonstrable, unaddressed gap against a must-have this phase's own planning explicitly declared. Recommend either a small follow-up task to apply the established calm-title treatment to `projects-client.tsx`, or an explicit, recorded decision to exclude Projects from D-01/D-02 scope (and correcting 25-06-PLAN.md's must-have wording accordingly).

---

_Verified: 2026-07-10T12:30:00Z_
_Verifier: Claude (gsd-verifier)_
