# Phase 25: RepoVault Design Improvements - Context

**Gathered:** 2026-07-10
**Status:** Ready for planning
**Source:** Design Review Express Path (`docs/Repository design improvements/RepoVault Design Review.dc.html`)

<domain>
## Phase Boundary

Phase 25 implements the **July 2026 RepoVault Design Review** — 7 prioritized visual/UX refinements that reduce "cyberpunk intensity everywhere" and restore information hierarchy across the Dashboard, Scout, Compare, Collections, and Settings screens.

**Guiding principle (locked):** *The cyberpunk theme is an asset, not the interface.* Reserve intensity (glow, display font, saturated color) for moments that matter — the primary action, the active nav item, real alerts. Everything else calms down so hierarchy leads.

**In scope:** glow-intensity defaults, page-title typography, dashboard stat layout, empty states (Compare/Collections), semantic color usage, repo-card layout stabilization, and the "Issues" pill treatment. This is a **presentation-layer phase** only.

**Explicitly OUT of scope (scope fence — do NOT touch):**
- The six-theme system (theme switching, the set of themes) — the review explicitly says "none of this touches the six-theme system."
- The core Tron/cyberpunk identity (logo wordmark, the pixel font as the *logo* face, accent hues).
- Data / sync / GitHub API behavior — no functional or data-layer changes.

</domain>

<decisions>
## Implementation Decisions

Every finding below is a **locked decision** lifted verbatim-in-intent from the design review. Priority tiers (DO FIRST / NEXT / POLISH) define wave ordering.

### DO FIRST (High impact)

- **D-01 — Turn the glow down to a whisper** Set the *default* glow level to **Light** (currently Medium). Confine strong/full glow to exactly two roles per screen: (a) the single primary action (e.g. Sync, Send) and (b) the active nav item. Remove standing neon text-shadow / box-glow from body headings, cards, counters, and icons.

- **D-02 — Retire the pixel font as a workhorse** The blocky all-caps pixel display font currently sets every page title (e.g. "DASHBOARD", "REPO COMPARISON"). Restrict the pixel font to the **logo/wordmark only**. Set page titles in a clean, high-legibility sans (the existing body sans) at a calmer size and sentence case ("Dashboard", not "DASHBOARD").

- **D-03 — Collapse the seven-card stat wall** The dashboard opens with 7 equal-weight boxes (a "Top 5 AI Matches" CTA, five counters — Total / My Repos / Starred / Forked / Langs — and a language dropdown), pushing the repo grid below the fold. Replace the counter wall with ONE quiet **summary strip** (e.g. `129 repos · 44 starred · 49 forked · 36 owned · 13 languages · ✦ 5 AI matches`) so the repo grid leads. The language filter and AI-matches entry point are preserved but demoted out of the hero grid.

### NEXT (Medium impact)

- **D-04 — Give empty states a job to do** Compare and Collections open into a dark void with a tiny centered icon (app feels broken on first run). Replace with a purposeful empty-state card: a title, one line explaining what the feature does, and a primary action. Reference copy for Compare: title *"Compare repos side by side"*, body *"Stack up to 4 on stars, forks, activity and language. Pick your first two to begin."*, actions **[Add a repo]** + **[Use last comparison]**. Collections gets an analogous purposeful empty state.

- **D-05 — Make color mean something** On the dashboard the "Starred" count renders red and "Forked" renders green — they read as error/success. Category counters must share ONE **neutral** treatment. Reserve **red strictly for destructive/warning** states and **green for confirmations only**. Use the theme accent (not a full rainbow) when emphasis is wanted.

- **D-06 — Stabilize the repo card** Cards in the same row currently have unequal heights (tags / overflow / versions vary). Make every card equal height:
- Clamp description to exactly **two lines**, with a real **muted-italic "No description" fallback** (not an empty gap).
- Cap tags at **three chips, then a "+N" count** — never a wrapping second row.
- **Pin the stats row** (language · stars · forks · updated) to the bottom edge of every card.

### POLISH

- **D-07 — Quiet the "3 Issues" alarm** The solid-red pill glued to the bottom-left corner (under the nav) reads as a persistent system error. Resolve per what the pill actually surfaces (determine during research):
- If it's a dev/diagnostics affordance → move it into Settings **or** make it a muted, dismissible chip.
- If it surfaces real repo/sync issues → relabel clearly (e.g. "3 sync errors") and route it into a proper notifications surface rather than parking it under the nav.

Also audit remaining "rainbow" accents adjacent to D-05/D-07 against the theme accent.

### Claude's Discretion

- Exact token values for the "Light" glow level, precise sans size/weight for page titles, summary-strip separators, empty-state copy tone for Collections, card min-heights, and chip-overflow styling — match existing design tokens/components.
- Whether D-07 lands as "move to Settings" vs "relabel + notifications" — decided from what the pill currently represents (resolve during research).
- CSS-vs-structural approach for pinning stats rows / clamping descriptions — implementer's choice, provided acceptance criteria hold.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Design Review (source of truth)
- `docs/Repository design improvements/RepoVault Design Review.dc.html` — full 7-finding review with before/after mockups and the "Where to start" sequencing.
- `docs/Repository design improvements/public/screenshots/` — current-state captures: `dashboard.png`, `scout.png`, `compare.png`, `collections.png`, `settings.png`, `trending.png`.

### Code (to be pinned by research — RESEARCH.md lists exact paths)
- Theme / glow-level system (source of the configurable glow default + six themes).
- Page-title / heading component(s) using the pixel display font.
- Dashboard stat-card grid + summary counters + language filter + AI-matches CTA.
- Repo card component (description, tags, stats row).
- Compare and Collections empty-state renders.
- The "Issues" pill component and whatever feeds its count.

</canonical_refs>

<specifics>
## Specific Ideas

- Default glow: **Medium → Light**. Strong glow retained ONLY on the primary action + active nav item.
- Page titles: pixel font → body sans, sentence case, calmer size. Pixel font kept for the logo.
- Dashboard summary strip target format: `129 repos · 44 starred · 49 forked · 36 owned · 13 languages · ✦ 5 AI matches` (values are live data; the single-strip format is the target).
- Compare empty state (from review): *"Compare repos side by side / Stack up to 4 on stars, forks, activity and language. Pick your first two to begin."* + [Add a repo] [Use last comparison].
- Repo card: 2-line desc clamp; "No description" = muted italic; max 3 tags + "+N"; stats row bottom-pinned; equal card heights.
- Color semantics: red = destructive/warning only; green = success only; neutral for category counts; accent for emphasis.

## Wave ordering (from the review's "Where to start")
- **DO FIRST:** D-01 (glow→Light), D-02 (titles→sans), D-03 (dashboard summary strip).
- **NEXT:** D-04 (empty states), D-05 (neutral category colors), D-06 (equal-height cards).
- **POLISH:** D-07 (rehome/relabel issues pill) + adjacent rainbow-accent audit.

</specifics>

<deferred>
## Deferred Ideas

- The six-theme system and the core Tron identity are intentionally untouched (scope fence, not deferred work).
- A full app-wide color audit beyond D-05/D-07 adjacency is out of scope for this phase — capture as a follow-up if research shows it is large.

</deferred>

---

*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Context gathered: 2026-07-10 via Design Review Express Path*
