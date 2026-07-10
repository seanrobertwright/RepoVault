---
status: complete
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
source:
  - 25-01-SUMMARY.md
  - 25-02-SUMMARY.md
  - 25-03-SUMMARY.md
  - 25-04-SUMMARY.md
  - 25-05-SUMMARY.md
  - 25-06-SUMMARY.md
  - 25-07-SUMMARY.md
started: 2026-07-10T18:12:27Z
updated: 2026-07-10T18:12:27Z
---

## Current Test

[testing complete]

## Tests

### 1. App boots + dev "Issues" overlay repositioned
expected: With `npm run dev` running, the app boots cleanly and loads the dashboard. The Next.js dev-tools "N Issues" pill is at the bottom-RIGHT (not under the bottom-left nav), and is absent from a production `npm run build`. (D-07 / 25-05)
result: pass

### 2. Glow intensity is calm (Light) by default
expected: On a fresh session / a device that never set a glow preference, the UI glow reads as Light — subtle, not the intense neon Medium/Heavy. If you had previously saved a glow level, that saved choice still wins. (D-01 / 25-01)
result: pass

### 3. Page titles are calm sentence-case sans (not neon Orbitron)
expected: The page `<h1>` titles across Dashboard, Settings, Scout, Trending, All Repos, Collections, a Collection detail, a Project detail, Compare, and **Projects** all read as calm sentence-case sans at a moderate size — NOT blocky ALL-CAPS Orbitron with a neon glow. The sidebar "RepoVault" logo wordmark IS still the Orbitron/Tron treatment. (D-01/D-02 / 25-01, 25-06, 25-07)
result: pass

### 4. Dashboard leads with the grid + one quiet summary strip + working filters
expected: The Dashboard leads with the repo grid. Near the top is ONE quiet summary strip (repos · starred · forked · owned · languages) in neutral colors — not the old wall of seven colored stat cards. The language filter and the owned/starred/forked toggles now live in the search/filter row and still actually filter the grid when you use them. (D-03/D-05 / 25-02)
result: pass

### 5. Compare & Collections empty states are purposeful
expected: With no saved comparisons and no collections, the Compare and Collections pages show a purposeful empty-state card — an icon, a title, a one-line explainer, and a primary action button ("Add a repo" / "New Collection") — not a near-empty dark screen with a tiny lonely icon. (D-04 / 25-04)
result: pass

### 6. Repo cards: equal height, no standing glow
expected: In the dashboard grid, all repo cards in a row are the same height regardless of description length; cards have no permanent neon glow / drop-shadow at rest (a subtle hover effect is fine). Category/language chips read in neutral colors. (D-06/D-01/D-05 / 25-03)
result: pass
reported: "some cards are higher/taller than others"
severity: major
resolved_by: "25-08 (fix 45df5a9) — wired h-full through the two dashboard wrappers; user re-confirmed cards line up equal-height across a row"

### 7. Create buttons read as accent, not danger-red
expected: The create/primary buttons — Projects "New Project" AND "Create Project" (empty state), Collections "New Collection", and Scout "New Chat" — read as the theme ACCENT color, not alarm/danger red. In Scout, the chat sidebar / header / input-row dividers are neutral (not red). (D-05 / 25-02, 25-07)
result: pass

### 8. Genuine warning/destructive colors are preserved
expected: Real semantic colors are intact — a repo behind its upstream still shows red (forks-behind), "up to date" shows green, the Scout error banner is still red, and hovering a Scout chat session's delete (trash) icon still turns it red. Only the FALSE-red (create buttons / chat chrome) was neutralized. (D-05 preservation / 25-07)
result: pass

### 9. Notification badge + all six themes + Tron identity intact
expected: The notification unread badge reads as an accent count, not alarm-red. Cycling through all six theme-switcher dots recolors the whole UI correctly (titles, accents, cards) with the calm treatment holding in every theme; the six theme dots themselves and the Tron/Orbitron logo wordmark are unchanged, and the AI-status "connected" pill stays green. (D-05/D-07 + scope fences / 25-05, 25-01)
result: pass

## Summary

total: 9
passed: 9
issues: 0
pending: 0
skipped: 0

## Gaps

- truth: "In the dashboard grid, all repo cards in a row are equal height regardless of description length (D-06)"
  status: resolved
  reason: "User reported: some cards are higher/taller than others"
  severity: major
  test: 6
  root_cause: "Broken height:100% chain in the dashboard render path — the grid-item wrapper and the DraggableRepoCard wrapper lacked h-full, so RepoCard's h-full resolved against an auto-height parent and each card shrink-wrapped its content. repo-card.tsx was already correct (25-03 fixed the component in isolation but never wired h-full through the two dashboard wrappers)."
  artifacts:
    - "src/app/(dashboard)/dashboard-client.tsx:543 (grid-item wrapper — now `relative group/card h-full`)"
    - "src/components/dnd/draggable-repo-card.tsx:52 (DraggableRepoCard wrapper — now leading `h-full`)"
  missing: []
  resolved_by: "25-08 (commit 45df5a9 fix + 64edcb7 source-level regression guard); re-UAT confirmed equal-height"
  debug_session: ".planning/debug/repo-card-unequal-height.md"
