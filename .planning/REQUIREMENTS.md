# Requirements: RepoVault v1.1 UI Consistency

**Defined:** 2026-03-22
**Core Value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves

## v1.1 Requirements

Requirements for v1.1 UI Consistency milestone. Each maps to roadmap phases.

### Viewer Consistency

- [ ] **VIEW-10**: Clicking any repo card on any page opens the slide-in GitHubViewerPane (no full-page views)
- [ ] **VIEW-11**: No click action on any page navigates to GitHub unless an explicit "Open in GitHub" button is pressed
- [ ] **VIEW-12**: Dead RepoViewerPane component removed from codebase

### In-App File Viewer

- [ ] **FILE-01**: Clicking a file in the code browser shows syntax-highlighted content in the pane with line numbers
- [ ] **FILE-02**: File viewer uses cyberpunk-themed syntax highlighting (synthwave-84 with app background colors)
- [ ] **FILE-03**: Breadcrumb navigation allows returning from file view to directory tree
- [ ] **FILE-04**: Binary files and images are detected and shown with appropriate UI (download link, image preview)
- [ ] **FILE-05**: Files over 2000 lines are truncated with a "View on GitHub" link for full content

### Infrastructure

- [ ] **INFRA-01**: Shiki singleton uses globalThis pattern to prevent hot-reload memory leaks
- [ ] **INFRA-02**: defaultBranch is passed from viewer pane to FileTreeBrowser (no hardcoded "main")
- [ ] **INFRA-03**: StatsBarProps type mismatch in dashboard-client.tsx is resolved
- [ ] **INFRA-04**: @prisma/adapter-libsql build failure is resolved or removed

### Card Styling

- [ ] **CARD-01**: Repo cards share consistent visual tokens (colors, spacing, borders) across dashboard, trending, projects, and scout

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### File Viewer Enhancements

- **FILE-06**: File history/blame view in pane
- **FILE-07**: GitHub permalink copy from file viewer
- **FILE-08**: Server-side highlight route for zero cold-start

### Viewer Enhancements

- **VIEW-13**: Search page gets viewer integration
- **VIEW-14**: In-pane file editing (Monaco) from file viewer

## Out of Scope

| Feature | Reason |
|---------|--------|
| Monaco editor in file viewer | Read-only view only -- Monaco adds 2MB bundle to all pages |
| Full-page repo viewer route | Slide-in pane is the unified pattern per user decision |
| In-pane file editing | Editing stays on the /blob/ route with Monaco; pane is read-only |
| Card component merge | Cards have different contexts (drag handles in projects, action buttons in trending) -- share tokens, not components |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| VIEW-10 | Phase 9 | Pending |
| VIEW-11 | Phase 8 | Pending |
| VIEW-12 | Phase 9 | Pending |
| FILE-01 | Phase 8 | Pending |
| FILE-02 | Phase 8 | Pending |
| FILE-03 | Phase 8 | Pending |
| FILE-04 | Phase 8 | Pending |
| FILE-05 | Phase 8 | Pending |
| INFRA-01 | Phase 7 | Pending |
| INFRA-02 | Phase 7 | Pending |
| INFRA-03 | Phase 7 | Pending |
| INFRA-04 | Phase 7 | Pending |
| CARD-01 | Phase 9 | Pending |

**Coverage:**
- v1.1 requirements: 13 total
- Mapped to phases: 13
- Unmapped: 0

---
*Requirements defined: 2026-03-22*
*Last updated: 2026-03-22 after roadmap creation*
