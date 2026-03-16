# Requirements: RepoVault v1.0 Polishing

**Defined:** 2026-03-15
**Core Value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves

## v1 Requirements

Requirements for v1.0 Polishing milestone. Each maps to roadmap phases.

### Dashboard Filtering

- [x] **FILT-01**: User can click starred count in stats bar to filter repos by starred status
- [x] **FILT-02**: User can click forked count in stats bar to filter repos by forked status
- [x] **FILT-03**: User can select a language from a dropdown to filter repos by language
- [x] **FILT-04**: Active filters persist in URL query string for bookmarkable filtered views

### Trending Actions

- [x] **TREND-01**: User can star a trending repo with a color-styled button (optimistic update + revert on error)
- [x] **TREND-02**: User can fork a trending repo with a color-styled button
- [x] **TREND-03**: User can add a trending repo to comparison directly from trending page

### Cleanup

- [x] **CLEAN-01**: Web terminal feature and all related code removed (route, nav link, Docker refs)

### Comparison

- [x] **COMP-01**: Comparison table shows data freshness timestamp ("Data as of: [date]")

### Embedded GitHub Viewer

- [x] **VIEW-01**: User can view a list of issues with open/closed state badges in the repo viewer
- [x] **VIEW-02**: User can view a list of pull requests with state badges in the repo viewer
- [x] **VIEW-03**: User can view commit history (SHA, message, author, date) in the repo viewer
- [x] **VIEW-04**: User can view branches and access repo settings via deep-links in a Management tab
- [x] **VIEW-05**: User can open repo in github.dev editor from the Code tab
- [x] **VIEW-06**: Viewer uses hybrid approach — custom cyberpunk UI for reads, links out to GitHub for writes/complex operations
- [x] **VIEW-07**: GitHub API responses are cached with ETag conditional requests to manage rate limits

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Comparison

- **COMP-02**: User can search and add GitHub repos not in vault to comparison
- **COMP-03**: User can filter issues/PRs by label in embedded viewer

### Viewer

- **VIEW-08**: User can create issues/PRs inline without leaving RepoVault
- **VIEW-09**: User can view commit diffs inline with syntax highlighting

## Out of Scope

| Feature | Reason |
|---------|--------|
| iFrame embeds of github.com | GitHub sets X-Frame-Options: DENY — technically impossible |
| Full inline issue/PR creation | GitHub's creation UI is too complex to replicate well; link out instead |
| Real-time activity feed / webhooks | Massive scope for a personal local tool; on-demand refresh sufficient |
| Full code editor | github.dev already solves this; link to it instead |
| Multi-account GitHub support | Outside personal tool scope; run two instances if needed |
| Comparison table sorting | Fixed metric list with winner highlighting sufficient; sorting adds complexity for minimal gain |
| Mobile app | Web-first, desktop browser target |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FILT-01 | Phase 1 | Complete |
| FILT-02 | Phase 1 | Complete |
| FILT-03 | Phase 1 | Complete |
| FILT-04 | Phase 4 | Complete |
| TREND-01 | Phase 2 | Complete |
| TREND-02 | Phase 2 | Complete |
| TREND-03 | Phase 2 | Complete |
| CLEAN-01 | Phase 1 | Complete |
| COMP-01 | Phase 1 | Complete |
| VIEW-01 | Phase 3 | Complete |
| VIEW-02 | Phase 3 | Complete |
| VIEW-03 | Phase 3 | Complete |
| VIEW-04 | Phase 4 | Complete |
| VIEW-05 | Phase 4 | Complete |
| VIEW-06 | Phase 3 | Complete |
| VIEW-07 | Phase 3 | Complete |

**Coverage:**
- v1 requirements: 16 total
- Mapped to phases: 16
- Unmapped: 0

---
*Requirements defined: 2026-03-15*
*Last updated: 2026-03-15 — traceability filled after roadmap creation*
