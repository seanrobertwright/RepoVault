---
phase: 02-trending-inline-actions
verified: 2026-03-15T00:00:00Z
status: human_needed
score: 10/10 must-haves verified
re_verification: false
human_verification:
  - test: "Star button optimistic update in browser"
    expected: "Clicking star increments count immediately, button fills with gold glow; clicking again decrements and unfills"
    why_human: "Visual state transitions and count sync cannot be verified by static analysis"
  - test: "Star button error revert"
    expected: "If GitHub API returns an error, button reverts to previous state and error toast appears at bottom-center"
    why_human: "Requires a failed API condition to observe revert behavior and toast rendering"
  - test: "Fork confirmation dialog"
    expected: "Clicking fork opens modal with cyan styling, 'Fork this repository?' heading, and Never Mind / Fork Repository buttons"
    why_human: "Visual appearance and modal render quality requires browser verification"
  - test: "Fork success -> disabled Forked state"
    expected: "After confirming fork, button transitions to disabled cyan 'Forked' state with checkmark and success toast appears"
    why_human: "Requires live GitHub API call and DOM state transition"
  - test: "Compare navigation"
    expected: "Clicking Add to Compare navigates to /compare?add=owner/repo with that repo pre-loaded in the comparison set"
    why_human: "Requires navigation and the ?add= flow to execute in browser"
  - test: "Batch status on page load"
    expected: "On trending page load, already-starred repos show filled gold star button without user interaction"
    why_human: "Requires authenticated session with existing starred repos to observe initial state"
  - test: "Rate limit page-wide disable"
    expected: "When rate limited, all star and fork buttons become gray and disabled; compare button stays active; warning toast shows minutes remaining"
    why_human: "Requires triggering a rate limit condition; cannot simulate statically"
  - test: "Toast auto-dismiss and stacking"
    expected: "Toasts appear at bottom-center, auto-dismiss after 5 seconds, and max 3 are shown with oldest removed on overflow"
    why_human: "Animation timing and DOM portal rendering require live browser observation"
  - test: "Non-vault trending repo in compare"
    expected: "A trending repo not in the user's Prisma vault is fetched from GitHub and appears in the comparison table alongside vault repos"
    why_human: "Requires a live session and a trending repo that is not in the vault"
  - test: "Escape key dismisses fork dialog"
    expected: "Pressing Escape while fork confirmation dialog is open closes the dialog without forking"
    why_human: "Keyboard event behavior requires interactive browser session"
---

# Phase 2: Trending Inline Actions Verification Report

**Phase Goal:** Add inline action buttons (star, fork, compare) to trending repository cards with optimistic updates and error handling
**Verified:** 2026-03-15
**Status:** human_needed — all automated checks pass; browser verification required for interactive behavior
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

All truths derived from the `must_haves` blocks across Plans 01, 02, and 03.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | PUT /api/github/star stars a repo and returns `{starred: true}` | VERIFIED | `star/route.ts:60` returns `{ starred: true }` on 204 from GitHub |
| 2 | DELETE /api/github/star unstars a repo and returns `{starred: false}` | VERIFIED | `star/route.ts:102` returns `{ starred: false }` on 204 |
| 3 | POST /api/github/fork forks a repo and returns `{fullName, htmlUrl}` | VERIFIED | `fork/route.ts:72-75` returns both fields from GitHub response |
| 4 | GET /api/github/status returns star and fork status per repo | VERIFIED | `status/route.ts:65-84` builds `statuses` record with `starred` and `forked` booleans |
| 5 | All API routes return 401 when unauthenticated and 429 on rate limit | VERIFIED | All three routes check `session?.accessToken` (401) and `x-ratelimit-remaining === "0"` (429) |
| 6 | Toast renders at bottom-center with auto-dismiss after 5s | VERIFIED | `toast.tsx:105-108` sets 5000ms timeout; container has `fixed bottom-6 left-1/2 -translate-x-1/2` |
| 7 | ConfirmDialog renders modal overlay with heading, body, confirm, cancel | VERIFIED | `confirm-dialog.tsx:63-103` renders portal with backdrop + dialog with all four elements |
| 8 | User can star a trending card with optimistic update and error revert | VERIFIED | `action-buttons.tsx:56-101` applies optimistic update then reverts on non-ok response |
| 9 | Fork shows confirmation dialog, then transitions to disabled Forked state | VERIFIED | `action-buttons.tsx:104-148` and `176-177` show ConfirmDialog and disable button after `forked=true` |
| 10 | Compare button navigates to /compare?add=owner/repo | VERIFIED | `action-buttons.tsx:217-223` renders `<Link href={"/compare?add=" + encodeURIComponent(fullName)}>` |

**Score:** 10/10 truths verified

---

## Required Artifacts

### Plan 01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/app/api/github/star/route.ts` | Star/unstar API with PUT and DELETE | VERIFIED | Exports `PUT` and `DELETE`; calls `api.github.com/user/starred/`; handles rate limit and 401 |
| `src/app/api/github/fork/route.ts` | Fork API with POST | VERIFIED | Exports `POST`; calls `api.github.com/repos/{fullName}/forks`; handles 200/201/202 and `reauth: true` on 403 |
| `src/app/api/github/status/route.ts` | Batch star/fork status GET | VERIFIED | Exports `GET`; uses `Promise.allSettled` for star checks; single fork list call with `type=forks&per_page=100` |
| `src/components/ui/toast.tsx` | ToastProvider context + useToast hook | VERIFIED | Exports `ToastProvider` and `useToast`; uses `createPortal`; 5000ms auto-dismiss; max 3 toasts; action link support |
| `src/components/ui/confirm-dialog.tsx` | Modal confirmation dialog | VERIFIED | Exports `ConfirmDialog` with full `ConfirmDialogProps` interface; Escape key handler; scroll lock; `Loader2` spinner |

### Plan 02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/trending/action-buttons.tsx` | TrendingActionButtons with star, fork, compare | VERIFIED | Exports `TrendingActionButtons`; all three buttons implemented with correct API calls and state management |
| `src/app/(dashboard)/trending/trending-client.tsx` | Modified with ToastProvider, status state, action buttons | VERIFIED | Wraps in `ToastProvider`; contains `repoStatuses`, `statusLoading`, `rateLimited` state; renders `<TrendingActionButtons>` per card; "View on GitHub" removed |

### Plan 03 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/app/api/github/repo/route.ts` | GET endpoint returning CompareRepoData-shaped JSON | VERIFIED | Exports `GET`; fetches from `api.github.com/repos/{fullName}`; shapes response with `github:${fullName}` synthetic ID |
| `src/app/(dashboard)/compare/page.tsx` | Server component passing addRepo and addRepoExistingId | VERIFIED | Awaits `searchParams`; extracts `addRepo`; finds Prisma match; passes both props to `CompareClient` |
| `src/app/(dashboard)/compare/compare-client.tsx` | Client that handles ?add= and fetches non-vault repos | VERIFIED | Accepts `addRepo`/`addRepoExistingId`; `allRepos` is stateful; `useEffect` handles both Prisma-match and GitHub-fetch paths |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `star/route.ts` | GitHub API `/user/starred/{owner}/{repo}` | fetch with session.accessToken | WIRED | Line 44: `https://api.github.com/user/starred/${fullName}` |
| `status/route.ts` | GitHub API (parallel star checks) | Promise.allSettled | WIRED | Lines 28-48: `Promise.allSettled(repos.map(async ...))` |
| `action-buttons.tsx` | `/api/github/star` | fetch PUT/DELETE | WIRED | Line 68: `fetch("/api/github/star", { method: wasStarred ? "DELETE" : "PUT" ... })` |
| `action-buttons.tsx` | `/api/github/fork` | fetch POST | WIRED | Line 108: `fetch("/api/github/fork", { method: "POST" ... })` |
| `trending-client.tsx` | `/api/github/status` | fetch GET on mount | WIRED | Line 68: `fetch(\`/api/github/status?repos=${encodeURIComponent(fullNames)}\`)` |
| `trending-client.tsx` | `action-buttons.tsx` | renders TrendingActionButtons per card | WIRED | Lines 191-200: `<TrendingActionButtons fullName={repo.fullName} ... />` |
| `compare-client.tsx` | `/api/github/repo` | fetch on mount when addRepo set | WIRED | Line 84: `fetch(\`/api/github/repo?fullName=${encodeURIComponent(addRepo)}\`)` |
| `compare-client.tsx` | CompareRepoData state | merges fetched repo into allRepos | WIRED | Lines 90-91: `setAllRepos(prev => [...prev, repo]); setSelectedRepoIds(...)` |

---

## Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|---------------|-------------|--------|----------|
| TREND-01 | 02-01, 02-02 | User can star a trending repo with optimistic update + revert on error | SATISFIED | Star button in `action-buttons.tsx` implements full optimistic update, revert, and error toast |
| TREND-02 | 02-01, 02-02 | User can fork a trending repo with color-styled button | SATISFIED | Fork button shows ConfirmDialog, executes fork via API, transitions to disabled Forked state |
| TREND-03 | 02-03 | User can add a trending repo to comparison directly from trending page | SATISFIED | Compare button navigates to `/compare?add=`, which fetches non-vault repos from GitHub API |

All three Phase 2 requirements (TREND-01, TREND-02, TREND-03) are covered by the plans and verified against the actual codebase. No orphaned requirements found.

---

## Anti-Patterns Found

No blockers or warnings. The `return null` calls in `star/route.ts` and `fork/route.ts` are the `handleRateLimit` helper returning `null` when no rate limit is detected — this is the intended sentinel pattern. The `return null` in `confirm-dialog.tsx` is the `!open` early-exit guard. The `return []` in `compare-client.tsx` is a `useMemo` returning an empty array when no URL params are present. None of these are stubs.

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | — | — | No issues found |

---

## Human Verification Required

### 1. Star Button Optimistic Update

**Test:** On the trending page, click the star button on any recommended repo.
**Expected:** The star count increments immediately, the button fills with a gold color and glow. Clicking again decrements and unfills.
**Why human:** Visual state transitions and count-change rendering cannot be verified by static analysis.

### 2. Star Button Error Revert

**Test:** Simulate a network failure or revoke GitHub token, then click star.
**Expected:** The button reverts to its pre-click state and an error toast appears at the bottom-center of the screen.
**Why human:** Requires a controlled failure condition.

### 3. Fork Confirmation Dialog

**Test:** Click the fork button on any trending card.
**Expected:** A modal dialog appears with a blurred overlay, "Fork this repository?" heading, cyan-styled confirm button, and "Never Mind" cancel button.
**Why human:** Visual appearance and modal styling require browser observation.

### 4. Fork Success — Disabled Forked State

**Test:** Confirm a fork in the dialog.
**Expected:** The dialog closes, the fork button transitions to a disabled cyan "Forked" state with a checkmark, and a success toast appears.
**Why human:** Requires a live GitHub fork to complete.

### 5. Compare Flow — Non-Vault Repo

**Test:** Click "Add to Compare" on a trending repo that is NOT in the user's vault. Observe the /compare page.
**Expected:** The comparison page loads with that repo pre-selected in the comparison set, fetched via GitHub API.
**Why human:** Requires a specific session state where the trending repo is not a saved vault repo.

### 6. Batch Status on Page Load

**Test:** Load the trending page while authenticated with repos already starred on GitHub.
**Expected:** Stars show as filled gold on page load without any user interaction.
**Why human:** Requires an authenticated session with known starred repositories.

### 7. Rate Limit Page-Wide Disable

**Test:** Exhaust the GitHub rate limit (or mock a 403 with rate limit headers), then observe trending page.
**Expected:** All star and fork buttons become gray and non-interactive; the compare button remains active; a warning toast shows the minutes until reset.
**Why human:** Requires triggering an actual rate limit state.

### 8. Toast Auto-Dismiss and Stacking

**Test:** Trigger multiple toasts in quick succession (e.g., star/unstar repeatedly).
**Expected:** Up to 3 toasts stack at bottom-center; each auto-dismisses after 5 seconds with a slide-out animation; a 4th toast removes the oldest.
**Why human:** Animation timing and DOM portal behavior require live observation.

### 9. Escape Key Dismisses Fork Dialog

**Test:** Open the fork confirmation dialog, then press Escape.
**Expected:** The dialog closes without initiating a fork.
**Why human:** Keyboard event handling requires an interactive session.

---

## Gaps Summary

No automated gaps found. All 10 observable truths are verified against the actual codebase. All 10 artifacts exist at the expected paths and are substantively implemented (not stubs). All 8 key links are wired end-to-end. All three requirements (TREND-01, TREND-02, TREND-03) are satisfied by concrete code evidence.

The `human_needed` status reflects that this phase is user-facing and interactive — the correctness of optimistic updates, visual transitions, toast animations, and modal behavior can only be confirmed with a live browser session and an authenticated GitHub account.

---

_Verified: 2026-03-15_
_Verifier: Claude (gsd-verifier)_
