---
phase: 09-viewer-consistency-and-card-styling
verified: 2026-03-23T13:37:43Z
status: human_needed
score: 5/7 must-haves verified
re_verification: false
human_verification:
  - test: Visit all 6 pages and click any repo card
    expected: GitHubViewerPane slides in from right with README tab active on all 6 pages
    why_human: Tab default confirmed in code but slide-in animation and content rendering require a running browser
  - test: Hover over repo cards on multiple pages
    expected: Border intensifies to stronger cyan glow with NO translateY/lift effect
    why_human: CSS hover transitions cannot be verified statically
  - test: On project detail page click card to open viewer then click a different card
    expected: Viewer content swaps instantly (no flicker) and drag-to-reorder still works
    why_human: State swap and DnD interaction require runtime verification
  - test: On scout page verify Why This Repo context appears outside the card borders
    expected: Relevance score, reason text, and action buttons are outside the unified card border
    why_human: Visual layout of wrapper vs card content requires browser inspection
---

# Phase 9: Viewer Consistency and Card Styling Verification Report

**Phase Goal:** Every repo card on every page opens the slide-in viewer pane, dead viewer code is removed, and card styling uses shared visual tokens
**Verified:** 2026-03-23T13:37:43Z
**Status:** human_needed
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Clicking any repo card on all 6 pages opens GitHubViewerPane defaulting to README tab | ? UNCERTAIN | GitHubViewerPane imported and rendered in all 6 pages; useState defaulting to readme confirmed. Visual/runtime confirmation needed. |
| 2 | Every repo card has identical neon-cyan border styling with glow-intensify hover | ? UNCERTAIN | RepoCard applies neon-cyan Tailwind on all pages. .neon-card CSS class exists in globals.css but component uses equivalent inline Tailwind. Visual confirmation needed. |
| 3 | No page renders inline JSX cards or page-specific card components for repos | VERIFIED | Zero matches for ProjectRepoCard, RepoSuggestionCard, InlineGitHubViewer in src/. Trending has 8 RepoCard usages. Project uses RepoCard inside SortableRepoCard. Scout uses RepoCard inside ScoutSuggestionWrapper. |
| 4 | RepoViewerPane does not exist in the codebase | VERIFIED | src/components/repos/repo-viewer-pane.tsx deleted; zero imports found. |
| 5 | InlineGitHubViewer does not exist in the codebase | VERIFIED | src/components/projects/inline-github-viewer.tsx deleted; zero imports found. |
| 6 | No file imports any of the four deleted components | VERIFIED | grep across all src/ returns zero matches. |
| 7 | TypeScript compiles cleanly with zero errors | VERIFIED | npx tsc --noEmit exits with zero output. |

**Score:** 5/7 truths fully verified, 2/7 need human confirmation (visual/runtime)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| src/lib/language-colors.ts | Shared languageColors constant | VERIFIED | Exports languageColors Record with 22 languages. Imported by repo-card.tsx, comparison-table.tsx, repo-selector.tsx. |
| src/lib/card-adapters.ts | Data adapter functions | VERIFIED | Exports projectRepoToCardData, suggestionToCardData, and ProjectRepoData interface. Both adapters produce complete RepoCardData. |
| src/components/dashboard/repo-card.tsx | Unified RepoCard with neon styling | VERIFIED | Exports RepoCard and RepoCardData. Uses div role=button with onClick (no Link wrapper). Applies neon-cyan border/glow via Tailwind. Imports languageColors from shared module. onViewerOpen is required prop. |
| src/app/globals.css | .neon-card CSS class | VERIFIED | .neon-card defined at line 71 with border rgba(0,240,255,0.2) and hover glow. No translateY. |
| src/components/repos/repo-viewer-pane.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/repos/file-tree.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/repos/readme-viewer.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/repos/repo-actions.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/projects/inline-github-viewer.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/projects/project-repo-card.tsx | DELETED | VERIFIED | File does not exist. |
| src/components/scout/repo-suggestion-card.tsx | DELETED | VERIFIED | File does not exist. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| trending-client.tsx | repo-card.tsx | import RepoCard | WIRED | Line 13 import; used 8 times with onViewerOpen={handleCardClick} on every RepoCard. |
| project-detail-client.tsx | GitHubViewerPane.tsx | GitHubViewerPane slide-in | WIRED | Line 29 import, line 721 render with selectedRepo state guard. |
| scout-chat.tsx | GitHubViewerPane.tsx | GitHubViewerPane slide-in | WIRED | Line 26 import, line 503 render with selectedRepo state guard. |
| project-detail-client.tsx | repo-card.tsx | RepoCard with onViewerOpen | WIRED | Line 449: RepoCard with onViewerOpen={handleRepoClick}. Uses projectRepoToCardData() adapter. |
| scout-chat.tsx | card-adapters.ts | suggestionToCardData | WIRED | Line 25 import; used in ScoutSuggestionWrapper to convert suggestion to RepoCardData. |
| All source files | Deleted components | Zero remaining imports | VERIFIED | grep for all deleted component names across src/ returns zero matches. |

### Requirements Coverage

| Requirement | Status | Notes |
|-------------|--------|-------|
| Every repo card on every page has identical neon-cyan border styling | NEEDS HUMAN | Programmatic checks pass; visual confirmation needed |
| Every card click opens GitHubViewerPane slide-in with README default tab | NEEDS HUMAN | Wiring verified; runtime behavior needs human |
| TypeScript compiles with zero errors | SATISFIED | tsc --noEmit passes |
| Data adapters correctly convert project repo and scout suggestion shapes | SATISFIED | Both adapters produce complete RepoCardData; tsc confirms type safety |
| Zero dead viewer/card components remain in codebase | SATISFIED | All 8 deleted components confirmed absent |
| Zero temp files remain in src/ | SATISFIED | No .tmp. files found in src/ |
| All languageColors duplicates removed | SATISFIED | Only language-colors.ts defines the map; all usages import from it |

### Anti-Patterns Found

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| src/components/dashboard/repo-card.tsx line 41 | Uses inline Tailwind for neon border instead of .neon-card CSS class | INFO | .neon-card exists in globals.css but not applied to component. RepoCard achieves identical visual result via equivalent Tailwind utilities. Not a stub. No functional impact. |

No blockers or warnings found.

### Human Verification Required

#### 1. Cards Open GitHubViewerPane With README Default on All Pages

**Test:** Start npm run dev. Visit dashboard, trending, all-repos, a collection detail, a project detail, and the scout page. Click one repo card on each page.
**Expected:** On every page, the slide-in viewer pane appears from the right with the README tab selected and content loading.
**Why human:** useState defaulting to readme confirms the default in code, but the slide-in animation, README API call, and rendered content require a running browser.

#### 2. Neon Glow Hover - No Lift Effect

**Test:** Hover over several repo cards on dashboard and trending pages.
**Expected:** The card border brightens from a dim cyan to a stronger cyan, and a soft glow appears. The card does NOT translate or lift upward.
**Why human:** CSS hover transitions cannot be observed statically.

#### 3. Project Page - Viewer Swap and Drag-to-Reorder

**Test:** On a project detail page, click one card (viewer opens), then click a second card without closing the viewer. Then drag a card to reorder it.
**Expected:** Clicking a second card swaps the viewer content instantly (no close/reopen flicker). The drag handle is visible on hover and reordering works.
**Why human:** State swap behavior and DnD kit interaction require runtime verification.

#### 4. Scout Page - AI Context Outside Card Borders

**Test:** On the scout page, inspect repo suggestions visually.
**Expected:** Why This Repo context (relevance score, reason text, relevant features) and action buttons appear outside the unified card border, not inside it.
**Why human:** Visual layout of wrapper vs card content requires browser inspection.

### Gaps Summary

No gaps found in automated checks. All deleted files are absent, all key wiring is present, TypeScript is clean, and all 6 pages import and render GitHubViewerPane. Four items require human visual/runtime confirmation before the phase can be fully signed off.

One minor deviation: the .neon-card CSS class was added to globals.css as planned but the RepoCard component uses equivalent inline Tailwind classes instead of applying neon-card. The visual output is identical - this is not a gap.

---

_Verified: 2026-03-23T13:37:43Z_
_Verifier: Claude (gsd-verifier)_
