---
phase: 17-ai-commit-classifier
plan: 03
subsystem: classifier-ui
tags: [nextjs, api-route, react, settings, tailwind, vitest, testing-library]

# Dependency graph
requires:
  - phase: 17-ai-commit-classifier
    provides: "UserSettings.aiDailyCapCents / enableAiExplanations (schema), AIUsage(createdAt) index, haiku-4.5 pricing"
  - phase: 16-data-layer-sync-foundation
    provides: "auth() from @/lib/auth, prisma from @/lib/prisma, /api/sync/repo/[owner]/[name] route pattern (401/404/202 shape)"
provides:
  - "GET /api/ai/spend — single source of truth for rolling-24h AI spend {spendCents, capCents, resumesAt}"
  - "POST /api/classify/repo/[owner]/[name] — manual Re-classify trigger (202, fire-and-forget via queueMicrotask)"
  - "AISpendIndicator — sidebar-footer component polling /api/ai/spend every 30s"
  - "AIFeaturesCard — Settings card (toggle + cap input + live spend progress bar)"
  - "/api/settings/sync whitelist extended with enableAiExplanations (bool) + aiDailyCapCents (int, [0, 100000])"
affects: [19-graph-drawer]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Deferred-import isolation pattern — classifier-import.ts wraps dynamic import(\"@/lib/graph/classifier\") so routes compile and tests mock cleanly even when the imported module is under parallel development"
    - "Per-card settings loader (<AIFeaturesCardLoader/>) matches the existing settings-client convention where each card fetches its own initial values via /api/settings/sync rather than threading props from the RSC page"

key-files:
  created:
    - "src/app/api/ai/spend/route.ts"
    - "src/app/api/ai/spend/__tests__/route.test.ts"
    - "src/app/api/classify/repo/[owner]/[name]/route.ts"
    - "src/app/api/classify/repo/[owner]/[name]/classifier-import.ts"
    - "src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts"
    - "src/components/layout/ai-spend-indicator.tsx"
    - "src/app/(dashboard)/settings/ai-features-card.tsx"
    - "src/app/(dashboard)/settings/__tests__/ai-features-card.test.tsx"
    - ".planning/phases/17-ai-commit-classifier/deferred-items.md"
  modified:
    - "src/components/layout/sidebar.tsx"
    - "src/app/(dashboard)/settings/settings-client.tsx"
    - "src/app/api/settings/sync/route.ts"

key-decisions:
  - "Plan said edit /api/settings/route.ts — that file does not exist. Actual settings API is /api/settings/sync/route.ts (PUT whitelist). Extended that handler instead (Rule 3 deviation)."
  - "Plan said use getSession from @/lib/auth. Project uses auth() from @/lib/auth. Matched existing convention (Rule 3 deviation)."
  - "Settings data loaded per-card via /api/settings/sync (existing convention) rather than threaded as props from an RSC parent. Introduced <AIFeaturesCardLoader/> wrapper to keep page.tsx untouched."
  - "AISpendIndicator and AIFeaturesCard progress bar stayed BESPOKE (Research Open Q #4) — share only the /api/ai/spend feed, not a component. Different visual contexts (compact pill vs full-width bar) did not warrant a shared component."
  - "classifier-import.ts isolates the dynamic import(\"@/lib/graph/classifier\") behind a single function — gives tests a clean vi.mock target (../classifier-import) and keeps the route handler body readable. @ts-expect-error on the dynamic import until Plan 17-02's runClassifier export lands (see Handoff below)."
  - "Repo-page 'Re-classify commits' button wiring DEFERRED to Phase 19 (repo-page work). This plan ships only the API endpoint — UI button will be added alongside other repo-page controls."

patterns-established:
  - "Mock dynamic-import indirection — when a route depends on a parallel-plan module, wrap the dynamic import in a sibling file that tests can vi.mock instead of mocking the dynamic specifier directly (which fails because the physical module may not exist at test time)."

requirements-completed: [SETTING-01]

# Metrics
duration: ~7min
completed: 2026-04-21
---

# Phase 17 Plan 03: Classifier UI + Settings + Manual Trigger Summary

**Surface the classifier to users: `/api/ai/spend` single-source-of-truth feed, always-visible sidebar spend indicator, Settings "AI Features" card (toggle + dollar cap input + live progress bar), and manual `/api/classify/repo/[owner]/[name]` Re-classify endpoint — all file-disjoint from Plan 17-02's orchestrator, running in parallel in Wave 2.**

## Performance

- **Duration:** ~7 min
- **Tasks:** 2 (both TDD, RED → GREEN)
- **Commits:** 4 (2 RED tests + 2 GREEN implementations)
- **Files created:** 9 | **Files modified:** 3

## Tasks Completed

### Task 1: /api/ai/spend + AISpendIndicator + sidebar wiring
- **Commit (RED):** `e6a93f4` — test(17-03): add failing tests for /api/ai/spend GET
- **Commit (GREEN):** `ba2579c` — feat(17-03): add /api/ai/spend + AISpendIndicator in sidebar
- **Route:** `src/app/api/ai/spend/route.ts` — uses `auth()` + `prisma.aIUsage.aggregate` + `prisma.userSettings.findUnique`; `spendCents = Math.round((sum ?? 0) * 100)`, `capCents` defaults to 500.
- **Component:** `src/components/layout/ai-spend-indicator.tsx` — "use client", `setInterval(load, 30_000)`, renders pill `AI: $X.XX/$Y.YY` with red tint when capped, `AI: --` during initial load / on error.
- **Sidebar location:** Inside the `SidebarFooter` inside `!isCollapsed` block, BELOW `<GlowSelector />` and gated on `session?.user` (matches other session-gated footer content). Future layout refactors: keep it in the `px-2 pb-1 flex flex-col gap-2` footer wrapper.
- **Verification:** 3/3 vitest green.

### Task 2: AIFeaturesCard + manual classify + settings extension
- **Commit (RED):** `1b61c4f` — test(17-03): add failing tests for manual classify route + AIFeaturesCard
- **Commit (GREEN):** `fa8f00a` — feat(17-03): add AIFeaturesCard + manual classify route + settings whitelist
- **AIFeaturesCard:** Toggle (checkbox), numeric dollar input (`$` prefix, `step=0.01`, converted to cents on save via `Math.round(parseFloat(v) * 100)`), live progress bar reading from `/api/ai/spend` every 30s. Saves through `PUT /api/settings/sync`. Shows "Saved" on success, "Error saving" on failure.
- **Settings client wiring:** `<AIFeaturesCardLoader/>` rendered above `<GitHubSyncCard/>`; loader fetches `/api/settings/sync` for initial values.
- **/api/settings/sync:** GET now returns `enableAiExplanations` + `aiDailyCapCents` with defaults (`false`, `500`). PUT whitelist adds both fields; `aiDailyCapCents` must be an integer in `[0, 100000]`, else 400.
- **Manual classify route:** `POST /api/classify/repo/[owner]/[name]` — mirrors Phase 16-04 sync route error shape (401 "Unauthorized", 404 "Repo not found: o/n"), uses `prisma.repo.findFirst({where: {fullName, userId}})` for ownership gate, schedules classifier via `queueMicrotask` + `runClassifierDeferred` (see Key Decisions), returns `{accepted: true, repoId}` with 202.
- **Manual-trigger URL shape for Phase 19 repo-page button:** `POST /api/classify/repo/{owner}/{name}` with no body; expects `202 {accepted: true, repoId: string}` on success.
- **Verification:** 7/7 vitest green across both route + component tests.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan assumed `/api/settings/route.ts` exists; it does not**
- **Found during:** Task 2 Step A (Read `src/app/api/settings/route.ts`)
- **Issue:** Plan instructed extending a POST handler at `/api/settings`. Actual project layout has `/api/settings/ai/`, `/api/settings/ai/usage/`, `/api/settings/sync/`, `/api/settings/claude-login/` — but NO top-level `/api/settings/route.ts`. The general-purpose settings whitelist lives on `PUT /api/settings/sync` (despite the path suggesting sync-only, it already whitelists `glowLevel`, `trendingRepoCount`, `scoutMinRepos`, etc.).
- **Fix:** Extended `/api/settings/sync/route.ts` instead: added `enableAiExplanations` + `aiDailyCapCents` to both the GET response and PUT whitelist. AIFeaturesCard POSTs to `/api/settings/sync` with method PUT (not POST).
- **Files modified:** `src/app/api/settings/sync/route.ts`
- **Commit:** `fa8f00a`

**2. [Rule 3 - Blocking] Plan referenced `getSession()`; project uses `auth()`**
- **Found during:** Reading existing route handlers
- **Issue:** Plan's sample code imports `getSession from "@/lib/auth"`. Project uses NextAuth v5 `auth()` from `@/lib/auth` (see `/api/sync/repo/[owner]/[name]/route.ts`, `/api/settings/sync/route.ts`).
- **Fix:** Used `auth()` in both new routes. No behavior change — plan noted "match existing import path".

**3. [Rule 3 - Blocking] Dynamic `import("@/lib/graph/classifier")` fails in vitest before 17-02 lands**
- **Found during:** Task 2 test run (classify route 202-path test)
- **Issue:** Plan's code used inline `queueMicrotask(() => import("@/lib/graph/classifier").then(...))`. Vitest's `vi.mock("@/lib/graph/classifier", ...)` did not intercept dynamic imports cleanly when the physical module was absent at test time (ERR_MODULE_NOT_FOUND). runClassifier was never invoked in tests.
- **Fix:** Extracted the dynamic import into `classifier-import.ts#runClassifierDeferred`. Tests mock `../classifier-import` which is a concrete existing file. Route code: `queueMicrotask(() => runClassifierDeferred({repoId, userId}).catch(...))`. Added `@ts-expect-error` on the dynamic `import()` inside classifier-import.ts with a rationale tied to the parallel 17-02 dependency.
- **Files modified/created:** `src/app/api/classify/repo/[owner]/[name]/classifier-import.ts` (new), `src/app/api/classify/repo/[owner]/[name]/route.ts`, `src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts`
- **Commit:** `fa8f00a`

**4. [Rule 3 - Blocking] Settings data flow — no RSC page extension needed**
- **Found during:** Reading `src/app/(dashboard)/settings/page.tsx`
- **Issue:** Plan suggested extending an RSC parent's prisma select to include the two new fields and threading them as props to a client component. In practice, `page.tsx` is a minimal auth gate that renders `<SettingsClient/>` with NO data props — each card inside `settings-client.tsx` fetches its own settings from `/api/settings/sync`.
- **Fix:** Followed the existing pattern. Introduced `<AIFeaturesCardLoader/>` wrapper inside `settings-client.tsx` that fetches initial values and renders `<AIFeaturesCard initialSettings={...}/>`. `page.tsx` untouched.
- **Files modified:** `src/app/(dashboard)/settings/settings-client.tsx`

### Out-of-scope (logged, not fixed)

Recorded in `.planning/phases/17-ai-commit-classifier/deferred-items.md`:
- Pre-existing TS errors in `src/lib/graph/classifier/__tests__/*.test.ts` (4 files) — belong to Plan 17-02's work, now partially landed.
- Pre-existing TS2769 in `src/lib/security/__tests__/orchestrator.test.ts(137)` — not caused by 17-03.

## Auth Gates

None — all work local; no CLI/API calls in tests. Manual verification (plan `<verification>` smoke list) is gated on a running dev server + GitHub login session; not executed in this autonomous run.

## Output Checklist (from plan `<output>` block)

- ✅ **AISpendIndicator & Settings progress bar — shared component or bespoke?** → BESPOKE. Both read from `/api/ai/spend` but render different visual affordances (compact pill vs progress-bar row). A shared component would couple two very different layouts; kept them sibling consumers of the same feed instead.
- ✅ **Exact sidebar insertion point** → `SidebarFooter` > inner `!isCollapsed` wrapper, as the THIRD child after `<ThemeSwitcher />` and `<GlowSelector />`, gated on `session?.user`. See `src/components/layout/sidebar.tsx` — search for the `AISpendIndicator` JSX block.
- ✅ **Manual-trigger URL shape for Phase 19** → `POST /api/classify/repo/{owner}/{name}` (no body) → `202 {accepted: true, repoId: string}` | `401 {error: "Unauthorized"}` | `404 {error: "Repo not found: owner/name"}`.
- ✅ **Re-classify button wiring — included or deferred?** → DEFERRED to Phase 19. Rationale: the button lives on the repo page (Phase 19's domain), will sit alongside sync/scan controls whose styling conventions live in repo-page components. Shipping only the API surface keeps this plan file-disjoint from any repo-page component touching.

## Wave 2 Verification Gate

| Check | Result |
|-------|--------|
| `npx vitest run src/app/api/ai/spend/` | ✅ 3/3 |
| `npx vitest run src/app/api/classify/repo/` | ✅ 3/3 |
| `npx vitest run src/app/\(dashboard\)/settings/__tests__/ai-features-card.test.tsx` | ✅ 4/4 |
| Combined: 10/10 tests green | ✅ |
| `npx tsc --noEmit` on 17-03 files | ✅ 0 errors |
| `npx tsc --noEmit` repo-wide | ⚠️ 1 pre-existing error in security orchestrator test (logged in deferred-items.md) |

## Self-Check: PASSED

**Files verified on disk:**
- ✅ `src/app/api/ai/spend/route.ts`
- ✅ `src/app/api/ai/spend/__tests__/route.test.ts`
- ✅ `src/app/api/classify/repo/[owner]/[name]/route.ts`
- ✅ `src/app/api/classify/repo/[owner]/[name]/classifier-import.ts`
- ✅ `src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts`
- ✅ `src/components/layout/ai-spend-indicator.tsx`
- ✅ `src/app/(dashboard)/settings/ai-features-card.tsx`
- ✅ `src/app/(dashboard)/settings/__tests__/ai-features-card.test.tsx`
- ✅ `.planning/phases/17-ai-commit-classifier/deferred-items.md`

**Commits verified in git log:**
- ✅ `e6a93f4` test(17-03): add failing tests for /api/ai/spend GET
- ✅ `ba2579c` feat(17-03): add /api/ai/spend + AISpendIndicator in sidebar
- ✅ `1b61c4f` test(17-03): add failing tests for manual classify route + AIFeaturesCard
- ✅ `fa8f00a` feat(17-03): add AIFeaturesCard + manual classify route + settings whitelist

## Handoff

**To Phase 19 (graph drawer / repo page):**
- Repo-page "Re-classify commits" button wires to `POST /api/classify/repo/{owner}/{name}`. Button fires, awaits 202, shows toast on response. No polling needed — classifier writes `CommitClassification.status` which the drawer already re-renders on.
- Sidebar `AISpendIndicator` is already globally visible; Phase 19 drawer does NOT need its own spend indicator.
- `AIFeaturesCard` already exposes the `enableAiExplanations` toggle. Phase 19's drawer should read `UserSettings.enableAiExplanations` to decide whether to include the AI explanation line in the commit card.

**To Plan 17-02 (if still iterating):**
- Manual classify route expects `runClassifier({repoId: string, userId: string}): Promise<void>` to be exported from `@/lib/graph/classifier`. Check `src/lib/graph/classifier/trigger.ts` (already exists) — verify the export name matches or add a barrel export. If 17-02's name is `triggerClassifier` or similar, update `classifier-import.ts#runClassifierDeferred` to match; the `@ts-expect-error` directive in that file will surface the mismatch at `npx tsc --noEmit` time and provide a clean TODO.

**Cross-cutting:**
- `/api/settings/sync` has become the central settings whitelist. If Phase 19 adds more UserSettings fields (e.g., `graphStalenessMs` controls, 2k-commit render cap), extend the same handler. Fields are additive — each `if (typeof body.field === ...)` block is self-contained.
