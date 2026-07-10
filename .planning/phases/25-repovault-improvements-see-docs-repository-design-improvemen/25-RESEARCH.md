# Phase 25: RepoVault Design Improvements - Research

**Researched:** 2026-07-10
**Domain:** Presentation-layer refinement (Next.js App Router + Tailwind v4 CSS tokens)
**Confidence:** HIGH (every finding pinned to exact files/symbols in the live codebase)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
Every finding D-01..D-07 is a locked decision lifted from the July 2026 Design Review. Priority tiers define wave ordering.

- **D-01 (High) — Turn the glow down to a whisper.** Default glow level Medium → **Light**. Confine strong/full glow to exactly two roles per screen: the single primary action (Sync/Send) and the active nav item. Remove standing neon text-shadow / box-glow from body headings, cards, counters, icons.
- **D-02 (High) — Retire the pixel font as a workhorse.** The blocky all-caps pixel display font currently sets every page title. Restrict pixel font to the **logo/wordmark only**. Page titles → clean body sans, sentence case ("Dashboard", not "DASHBOARD"), calmer size.
- **D-03 (High) — Collapse the seven-card stat wall.** Replace the 7 equal-weight dashboard boxes with ONE quiet summary strip (`129 repos · 44 starred · 49 forked · 36 owned · 13 languages · ✦ 5 AI matches`). Preserve language filter + AI-matches entry point but demote them out of the hero grid.
- **D-04 (Med) — Give empty states a job to do.** Compare + Collections empty states → purposeful cards (title + one-line explainer + primary action). Compare copy locked: title *"Compare repos side by side"*, body *"Stack up to 4 on stars, forks, activity and language. Pick your first two to begin."*, actions **[Add a repo]** + **[Use last comparison]**.
- **D-05 (Med) — Make color mean something.** Dashboard "Starred" count renders red, "Forked" renders non-neutral — read as error/success. Category counts → ONE neutral treatment. Reserve red = destructive/warning, green = success. Theme accent (not full rainbow) for emphasis.
- **D-06 (Med) — Stabilize the repo card.** Equal card heights: 2-line description clamp + muted-italic "No description" fallback; max 3 tag chips then "+N" (never a wrapping row); pin stats row (language · stars · forks · updated) to card bottom.
- **D-07 (Polish) — Quiet the "3 Issues" alarm.** Resolve per what the pill actually surfaces (determined below). Audit remaining rainbow accents against theme accent.

### Claude's Discretion
- Exact token values for "Light" glow, page-title sans size/weight, summary-strip separators, Collections empty-state copy, card min-heights, chip-overflow styling — match existing tokens/components.
- Whether D-07 lands as "move to Settings" vs "relabel + notifications" — decided from what the pill represents (**resolved in this research: it is the Next.js dev overlay** — see D-07).
- CSS-vs-structural approach for pinning stats rows / clamping descriptions.

### Deferred Ideas (OUT OF SCOPE)
- The six-theme system and the core Tron identity are intentionally untouched (scope fence).
- A full app-wide color audit beyond D-05/D-07 adjacency is a follow-up, not this phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

No formal REQ-IDs are mapped in REQUIREMENTS.md for this phase. The 7 findings D-01..D-07 ARE the requirements (per CONTEXT.md). Mapping table:

| ID | Description | Research Support |
|----|-------------|------------------|
| D-01 | Default glow Medium→Light; confine strong glow | Two default sites + token block + ~12 standing-glow application sites pinned below |
| D-02 | Pixel font → sans page titles | Global `h1,h2` Orbitron+uppercase rule + per-page `<h1>` sites pinned below |
| D-03 | 7-card wall → summary strip | `stats-bar.tsx` + data already computed in `dashboard-client.tsx` |
| D-04 | Purposeful empty states | Compare + Collections empty renders pinned; recommend shared `EmptyState` |
| D-05 | Neutral category colors | `stats-bar.tsx` statItems colors + repo-card adjacency |
| D-06 | Equal-height repo cards | `repo-card.tsx` (partial work already exists) |
| D-07 | Quiet Issues pill | Identified as Next.js dev overlay (framework, not app code) |
</phase_requirements>

## Summary

RepoVault is a **Next.js 16.1.6 App Router** app (React 19, standalone output) styled with **Tailwind CSS v4** (CSS-first `@theme inline`), **shadcn/Radix UI** primitives, `class-variance-authority`, and `lucide-react` icons. It is **dark-mode-only**. The entire design system lives in one file — `src/app/globals.css` — which defines six themes via `[data-theme="…"]`, four glow levels via `[data-glow="…"]`, and font tokens. Fonts are loaded in `src/app/layout.tsx` via `next/font/google`: **Orbitron** (`--font-orbitron`, the blocky Tron display/pixel face), **Rajdhani** (`--font-rajdhani`, the body sans), **Fira Code** (`--font-fira-code`, mono).

This is a pure presentation-layer phase. Every finding maps to a small number of concrete files. The two highest-leverage single edits are: (D-01) the glow default `"medium"` appears in **two** places that must both change; and (D-02) a single global CSS rule `h1, h2 { font-family: Orbitron; text-transform: uppercase }` in `globals.css` is what forces every page title into the pixel-uppercase treatment. D-07 was investigated to ground: the red "3 Issues" pill is **the Next.js dev-tools overlay** (framework, dev-only, never in production) — no app component renders it.

**Primary recommendation:** Sequence exactly per the review tiers. Do the token/global edits first (D-01 default + glow audit, D-02 global heading rule), because they change the visual baseline every other finding is judged against. Create one shared `EmptyState` component for D-04. Treat D-03 as its own plan (it has a functional wrinkle — the stat cards double as filter toggles). D-07 is a `next.config.ts` one-liner plus a rainbow-accent sweep.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Glow intensity tokens | CSS design system (`globals.css`) | — | Tokens keyed on `data-glow` attribute |
| Glow default selection | Client (React context + FOUC script) | — | `GlowProvider` + inline `<script>` in layout |
| Page-title typography | CSS design system (global `h1,h2` rule) + per-page `<h1>` | — | Global rule sets font; page clients set size/copy |
| Dashboard stat layout | Client component (`stats-bar.tsx`) | Client page (`dashboard-client.tsx` computes data) | Presentational; data already server-computed |
| Empty states | Client components (route clients) | New shared `ui/empty-state.tsx` | Rendered conditionally in each feature client |
| Semantic color usage | Client components + CSS tokens | — | Colors set inline/via Tailwind classes per component |
| Repo card layout | Client component (`repo-card.tsx`) | Grid parent (`dashboard-client.tsx`) | Card owns internal layout; parent owns grid |
| "Issues" pill | **Framework (Next.js dev overlay)** | `next.config.ts` | Not app code — configured, not built |

## Stack & Styling Summary

| Concern | Detail | Path |
|---------|--------|------|
| Framework | Next.js **16.1.6**, App Router, `output: "standalone"` | `next.config.ts`, `package.json` |
| UI runtime | React 19 | `package.json` |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss`), CSS-first `@theme inline` | `src/app/globals.css:288` |
| Component lib | shadcn + Radix UI (`@radix-ui/*`), `class-variance-authority`, `clsx`, `tailwind-merge` | `components.json`, `src/components/ui/` |
| Icons | `lucide-react` | throughout |
| State | `zustand` (`src/stores/`), `@tanstack/react-query` | `src/stores/dashboard-store.ts` |
| Fonts | `next/font/google`: Orbitron / Rajdhani / Fira Code | `src/app/layout.tsx:11-26` |
| Theme mechanism | `document.documentElement.dataset.theme` (6 themes) — **DO NOT TOUCH** | `globals.css:13-248` |
| Glow mechanism | `document.documentElement.dataset.glow` (off/light/medium/heavy) | `globals.css:254-273` |
| Dev server | `next dev -p 6809` | `package.json` scripts |
| Design tokens | All in oklch, in `:root`/`[data-theme]` blocks; `--glow`, `--glow-muted`, `--glow-color`, `--font-heading` | `globals.css` |

**Font tokens (globals.css:323-325):**
```css
--font-sans: var(--font-rajdhani), "Rajdhani", Arial, Helvetica, sans-serif;
--font-mono: var(--font-fira-code), "Fira Code", monospace;
--font-heading: var(--font-orbitron), "Orbitron", sans-serif;   /* the pixel/Tron face */
```

> NOTE: The design-review HTML (`RepoVault Design Review.dc.html`) styles its OWN mockups with Space Grotesk / IBM Plex. Those are the review document's fonts — **not** the app's. The app's body sans is **Rajdhani**; the display face is **Orbitron**. D-02 = "titles use the body sans" = **Rajdhani**.

## Per-Finding File Map

### D-01 — Turn the glow down to a whisper (HIGH)

**A. Change the default (two sites — LANDMINE: both must change together):**
1. `src/components/providers/glow-provider.tsx:39` — `defaultLevel = "medium"` → `"light"`. This is the React-context default used before hydration/DB seed.
2. `src/app/layout.tsx:46` — inline FOUC-prevention script: `d.glow=localStorage.getItem('thegridcn-glow')||'medium'` → `||'light'`. Sets `data-glow` before React mounts to avoid a flash.

Changing only one leaves a hydration flash or a wrong pre-hydration baseline. Existing users with a stored `thegridcn-glow` value keep their choice (localStorage/DB win over default) — this only changes the default for new devices. `[VERIFIED: codebase]`

**B. Glow token definitions (no change needed, reference only):** `globals.css:254-273` define `--glow`, `--glow-muted`, `--glow-pulse-peak` per level. `light` is already defined (12px / 0.25 alpha). `[VERIFIED: codebase]`

**C. Remove standing glow from non-primary surfaces (audit sites):**
| Surface | File:line | Current | Action |
|---------|-----------|---------|--------|
| Repo card box glow | `repo-card.tsx:49` | `shadow-[var(--glow-muted)] hover:shadow-[var(--glow)]` | Drop the standing `shadow-[var(--glow-muted)]`; keep subtle hover only |
| Repo card text drop-shadows | `repo-card.tsx:87,100,102,104,146,153,159,166,172,188,193` | `drop-shadow-sm/md` on name/desc/stats | Remove `drop-shadow-*` from body text/icons |
| Page-title text glow | `dashboard-client.tsx:431`, `compare-client.tsx:234`, `collections-client.tsx:63` | inline `style={{ textShadow: … }}` | Remove (also folds into D-02) |
| Stat card active glow / icon drop-shadow | `stats-bar.tsx:126,142,218,231` | box glow + `drop-shadow` filters | Superseded by D-03 rewrite |
| Help button hover glow | `app-shell.tsx:42` | `hover:shadow-[var(--glow-muted)]` | Optional: keep (minor, hover-only) |
| `.neon-card` hover | `globals.css:280-286,357-360` | hover `box-shadow: var(--glow-muted)` + pulse | Keep — hover-only, not standing |

**D. RETAIN strong glow on the two allowed roles:**
- **Active nav item:** sidebar `SidebarMenuButton isActive` — styling in `src/components/ui/sidebar.tsx` (shadcn sidebar) via `sidebar-*` tokens. Verify the active state reads strongly; may need to keep/add `var(--glow)` there.
- **Primary action:** e.g. "Sync GitHub" (`src/components/dashboard/import-button.tsx`), Scout "Send" (`src/components/scout/scout-chat.tsx`). These may retain `shadow-[var(--glow)]`.

Confidence: **HIGH** on A/B/C sites. The active-nav/primary-action retention is a judgement sweep — flag a verification step.

### D-02 — Retire the pixel font as a workhorse (HIGH)

**A. The root cause — one global rule (highest leverage):**
`src/app/globals.css:341-345`:
```css
h1, h2 {
  font-family: var(--font-orbitron), "Orbitron", sans-serif;
  letter-spacing: 0.03em;
  text-transform: uppercase;   /* this is why "Dashboard" renders "DASHBOARD" */
}
```
This global rule forces **every** `h1`/`h2` into pixel + uppercase. Page-title copy in JSX is already sentence case (e.g. `Dashboard`, `Collections`, `Repo Comparison`) — the uppercasing is CSS-driven. **Removing/scoping this rule** is the primary fix. `[VERIFIED: codebase]`

**Recommended approach:** Remove the global `h1, h2` Orbitron/uppercase rule (or scope it away from page content). Introduce a dedicated logo/wordmark class (e.g. `.font-display` or apply `font-[family-name:var(--font-heading)]`) used ONLY by the logo. Set page-title `<h1>`s to the body sans with a calmer size (review target ≈ 26px / weight 600, vs current `text-3xl` bold uppercase).

**B. Per-page title sites (set to sans, calmer size, sentence case):**
| Page | File:line | Current title markup |
|------|-----------|----------------------|
| Dashboard | `dashboard-client.tsx:429-434` | `<h1 className="text-3xl font-bold text-primary tracking-tight" style={{textShadow…}}>Dashboard</h1>` |
| Compare | `compare-client.tsx:232-238` | `<h1 className="text-3xl font-bold text-primary …" style={{textShadow…}}>… Repo Comparison</h1>` |
| Collections | `collections-client.tsx:61-66` | `<h1 className="text-3xl font-bold text-primary …" style={{textShadow…}}>Collections</h1>` |
| Others (same pattern) | `scout`, `trending`, `settings`, `security`, `repos`, `projects`, `user-vault`, `search` route clients | grep `text-3xl font-bold text-primary` — same idiom |

> Because these page-title `<h1>`s currently rely on the global rule for their font, once the global rule changes they auto-inherit the body sans. You still want to drop the inline `textShadow`, reduce size, and set `text-primary`→`text-foreground` (per review "Proposed" mockup shows near-white, not cyan).

**C. Keep pixel font on the logo/wordmark (LANDMINE — verify it survives):**
- Sidebar wordmark: `src/components/layout/sidebar.tsx:384` — `<span className="text-lg font-bold tracking-wider text-primary">RepoVault</span>`. This is a `<span>`, so it currently inherits **body Rajdhani**, NOT Orbitron. If the intent is "pixel font stays on the logo," this wordmark may need `--font-heading` **added** explicitly. **Verify against the login hero** (`src/components/login/hero-panel.tsx`) which likely renders the large wordmark. Do not assume the logo is currently Orbitron.
- The logo glyph itself is an SVG mask (`sidebar.tsx:368-383`) — unaffected.

**D. Do-not-break check:** README rendering uses its own `.readme-h1/.readme-h2` classes (`globals.css:392-407`) — independent of the global `h1,h2` rule, so README headings are safe. Section `h2`s inside feature pages WILL change from pixel-uppercase to sans — this is desirable per the review.

Confidence: **HIGH.**

### D-03 — Collapse the seven-card stat wall (HIGH)

**Primary file:** `src/components/dashboard/stats-bar.tsx` — the entire component is the 7-box grid (`grid grid-cols-2 lg:grid-cols-7 gap-4`, line 113). It renders 6 `statItems` (AI Matches / Total / My Repos / Starred / Forked / Languages) + a language `<select>` (lines 210-233) = 7 boxes.

**Data is already available** (no data-layer change): `dashboard-client.tsx:318-331` computes `stats` (`totalRepos`, `ownedCount`, `starredCount`, `forkedCount`, `languageCount`, `forksBehindCount`) and passes `trendingRepoCount`. Rebuild the strip from the same props.

**Change surface:**
1. Replace the 7-card grid with a single horizontal summary strip matching the review mockup (`129 repos · 44 starred · 49 forked · 36 owned · 13 languages · ✦ 5 AI matches`). Neutral typography (foreground/muted), thin `1px` dividers.
2. **AI-matches entry point** (currently `statItems[0]`, a `<Link href="/trending">`): demote to the right-aligned `✦ N AI matches` link in the strip.
3. **Language filter** (currently the `<select>` inside stats-bar): preserve but relocate — best home is the search+sort row in `dashboard-client.tsx:481-487` (next to `SortDropdown`). `onLanguageChange` handler already exists and is passed down.

**LANDMINE (functional, not just visual):** The Starred / Forked / My Repos cards are **also filter toggles** (`stats-bar.tsx:159-171` wires `onToggleStarred/onToggleForked/onToggleOwned`). A display-only summary strip removes the only UI entry point for toggling those source filters. Options for the planner to decide:
- (a) Make the strip counts clickable toggles (preserves affordance, but the review's strip is display-only), or
- (b) Add source filter chips/toggles to the search row so `FilterChips` (`src/components/dashboard/filter-chips.tsx`) + a new toggle control cover it.
The `activeFilters`/toggle handlers must not be orphaned. **This wrinkle is why D-03 warrants its own plan.**

Confidence: **HIGH** (layout/data); **MEDIUM** (filter-affordance relocation — needs a planner decision).

### D-04 — Give empty states a job to do (MEDIUM)

**Compare empty state:** `src/app/(dashboard)/compare/compare-client.tsx:368-380` — currently a centered `GitCompareArrows` icon + two muted lines. Replace with the locked copy card. Actions wire to existing handlers:
- **[Add a repo]** → focus the `RepoSelector` search input (it's always rendered above at line 347; open its dropdown via a ref/callback, or scroll+focus).
- **[Use last comparison]** → `handleLoadComparison(savedComparisons[0])` (savedComparisons is already a prop; only show this action when `savedComparisons.length > 0`).

**Collections empty state:** `src/app/(dashboard)/collections/collections-client.tsx:81-92` — already has a title ("No collections yet") + explainer, but **no primary action**. Add a **[New Collection]** button → `setModalOpen(true)` (the `CreateCollectionModal` is already wired at line 102). Also consider replacing the emoji 📁 with a lucide icon for consistency.

**No shared EmptyState component exists** (verified — no `empty-state.tsx` in `src/components/ui/`). **Recommendation:** create `src/components/ui/empty-state.tsx` (props: `icon`, `title`, `description`, `primaryAction`, `secondaryAction?`) and use it in both places. This also gives D-04 a testable unit and a reuse point for the dashboard filtered-empty state (`dashboard-client.tsx:496-508`).

Confidence: **HIGH.**

### D-05 — Make color mean something (MEDIUM)

**Dashboard counters (primary surface — folds into D-03):** `src/components/dashboard/stats-bar.tsx` `statItems` colors:
```
trending → var(--chart-1)   total → var(--primary)   owned → var(--chart-4)
starred  → var(--destructive)  ← RED (reads as error)
forked   → var(--ring)         ← saturated accent (reads as "success/green"-ish in screenshot)
languages → var(--chart-5)
```
(lines 29, 37, 44, 52, 60, 68). Since D-03 replaces this component with a neutral strip, the dashboard half of D-05 is satisfied by the D-03 rewrite (strip uses `--foreground`/`--muted-foreground`, accent only for the AI-matches mark).

**Repo-card adjacency:** `src/components/dashboard/repo-card.tsx`:
- `sourceConfig` badge colors (lines 11-16): star=destructive, fork=ring, own=chart-5, trending=chart-1 — a rainbow of category colors on the source badge.
- Stats-row icons: star `text-destructive` (line 152), fork `text-ring` (line 158).
- Discretion: neutralize these category indicators to `--muted-foreground` (or keep source badge accent but drop the red star). Flag as a planner decision — review's D-05 focus is the dashboard counts; repo-card is "adjacent."

**Legit color uses to PRESERVE (do not neutralize):**
- Forks-behind warning: `stats-bar.tsx:201-205` + `repo-card.tsx:180-190` (`--destructive` + Skull) = genuine warning.
- "Up to date" success: `repo-card.tsx:191-195` (`text-green-500`) = genuine confirmation.

Confidence: **HIGH.**

### D-06 — Stabilize the repo card (MEDIUM)

**Single file:** `src/components/dashboard/repo-card.tsx`. Card root is `flex flex-col gap-3` with `h-full` (line 83); grid parent is `dashboard-client.tsx:511`. **Partial work already exists:**
| Requirement | Current state | Gap / action |
|-------------|---------------|--------------|
| 2-line description clamp | `line-clamp-2` already present (line 109) | ✅ done |
| Muted-italic "No description" | Fallback text exists (line 110) but same styling as real desc | Render fallback as `<span className="italic text-muted-foreground/60">No description</span>` when `!repo.description` |
| Max 3 tags + "+N" | `slice(0,3)` + `+N` already present (lines 116, 129) | Mostly done; change `flex-wrap` (line 115) → single-row (`flex-nowrap overflow-hidden`) to guarantee no second row |
| Stats row pinned to bottom | Footer at line 138; relies on description `flex-1` | Add `mt-auto` to the footer `div`; ensure description block always renders (fallback) so tag-less/desc-less cards still align |

**Equal height:** with `mt-auto` on the footer + `h-full` card + guaranteed description block, cards in a row equalize. Consider whether a tags row that's absent on some cards needs a reserved slot (min-height) — Claude's discretion per CONTEXT. `[VERIFIED: codebase]`

Confidence: **HIGH.**

### D-07 — Quiet the "3 Issues" alarm (POLISH)

**RESOLVED: the red "3 Issues" pill is the Next.js dev-tools overlay — a framework affordance, not app code.** Evidence:
- No component in `src/` renders "N Issues" bottom-left (grepped `issues`, `fixed bottom-*`, `diagnostic`, `devtools`, `error.?count` — the only `fixed bottom-6` is the dashboard bulk-action bar, `dashboard-client.tsx:541`).
- `next.config.ts` has no `devIndicators` config, so Next 16's default dev overlay renders at **bottom-left** with the exact "N Issues" wording, a dismiss "X", and an expand chevron — matching `screenshots/dashboard.png` and `compare.png` precisely.
- The count = compile/runtime/console issues Next detects **in dev only**. It does **not** appear in `next build` / standalone production. `[VERIFIED: codebase + Next.js docs]`

**Therefore the review's "move to Settings / relabel to '3 sync errors' / route to notifications" options are moot — it is not app-surfaced data.** The correct treatment (Next.js 16 `devIndicators` API):
```ts
// next.config.ts
const nextConfig: NextConfig = {
  devIndicators: false,                       // hide entirely (errors still surface), OR
  // devIndicators: { position: 'bottom-right' }, // move away from the nav
};
```
`devIndicators: false` disables the overlay (Next still surfaces compile/runtime errors); `{ position }` accepts `'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'`. `[CITED: nextjs.org/docs/app/api-reference/config/next-config-js/devIndicators]`

Recommendation for planner: a one-line `next.config.ts` change (prefer `position: 'bottom-right'` to keep the dev tool but clear the nav, or `false` if the team wants it gone). Because it's dev-only, this is truly polish and could even be a doc note rather than a code change.

**Adjacent rainbow-accent audit (the second half of D-07):**
| Accent | File | Nature | Suggested treatment |
|--------|------|--------|--------------------|
| Notification "50" red badge (top-right) | `src/components/notifications/notification-bell.tsx` | Real unread count | Legit; consider theme-accent instead of pure red if it reads as alarm |
| Green "Gemini · gemini" AI status pill (top-right) | `src/components/layout/ai-status-indicator.tsx` | Connection status | Green = "connected" is acceptable success semantics; audit only |
| Theme dots (6 colors, sidebar footer) | `src/components/layout/theme-switcher.tsx` | Theme picker — **OUT OF SCOPE (scope fence)** | Do not touch |

Confidence: **HIGH** on identification; **HIGH** on the `devIndicators` fix (docs-confirmed).

## Cross-Cutting Concerns

| Shared surface | Touched by | Sequencing note |
|----------------|-----------|-----------------|
| `src/app/globals.css` | D-01 (glow tokens — reference), D-02 (global `h1,h2` rule) | Single file; land D-02's rule edit and any D-01 token reference in the same plan or coordinate to avoid churn. Edits are in different line ranges (254-273 vs 341-345). |
| `src/app/layout.tsx` | D-01 (FOUC script line 46) | Isolated one-line change |
| `src/components/dashboard/stats-bar.tsx` | D-03 (rewrite) **and** D-05 (colors) | D-03 rewrites the file; do D-05's dashboard portion **inside** D-03 to avoid a throwaway edit. |
| `src/components/dashboard/repo-card.tsx` | D-01 (drop-shadows), D-05 (star/fork colors), D-06 (layout) | Three findings touch one file — bundle into one repo-card plan or strictly order to avoid merge conflicts. |
| Per-page `<h1>` clients (dashboard/compare/collections/…) | D-01 (textShadow removal) + D-02 (size/font/copy) | Same lines; do D-01's textShadow removal together with D-02's title restyle per page. |
| New `src/components/ui/empty-state.tsx` | D-04 (Compare + Collections) | Create once, reuse twice. |

**Merge-conflict hotspots:** `repo-card.tsx` (D-01/D-05/D-06) and the page-title `<h1>`s (D-01/D-02). If parallelizing waves, keep these findings in the same plan or serialize them.

## Recommended Wave / Plan Grouping

Respecting the review's DO FIRST → NEXT → POLISH tiers:

**Wave 1 — DO FIRST (visual baseline; land before judging the rest)**
- **Plan A — Glow default + text/page-title glow removal (D-01, partial).** Two default sites (`glow-provider.tsx:39`, `layout.tsx:46`) + remove standing `drop-shadow`/`textShadow` from repo-card body text and page-title `<h1>`s; verify active-nav + primary-action retain glow.
- **Plan B — Typography reset (D-02).** Remove/scope the global `h1,h2` Orbitron+uppercase rule; restyle page-title `<h1>`s (sans, calmer size, `text-foreground`, sentence case); confirm logo/wordmark keeps the pixel face (add `--font-heading` if needed).
- **Plan C — Dashboard summary strip (D-03 + D-05 dashboard portion).** ⭐ **Own plan** — rewrite `stats-bar.tsx` to the neutral strip, relocate language filter to the search row, demote AI-matches link, AND resolve the filter-toggle affordance (planner decision). Folds in D-05's dashboard colors.

> Plans A and B both touch the per-page `<h1>`s — either keep them in one combined "titles + heading-glow" plan, or run A then B serially.

**Wave 2 — NEXT**
- **Plan D — Shared EmptyState + Compare/Collections (D-04).** Create `ui/empty-state.tsx`; wire Compare (locked copy + [Add a repo]/[Use last comparison]) and Collections ([New Collection]).
- **Plan E — Repo card stabilization + adjacent colors (D-06 + D-05 repo-card portion + D-01 repo-card drop-shadows).** All `repo-card.tsx` edits in one plan to avoid conflicts.

**Wave 3 — POLISH**
- **Plan F — Dev-indicator config + rainbow-accent audit (D-07).** `next.config.ts` `devIndicators` change; sweep notification-bell / ai-status accents. Small.

**Flag:** Plan C (D-03) is the largest and has a functional decision baked in — give it its own plan and an explicit UAT step for the filter toggles.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 3 + jsdom + @testing-library/react + @testing-library/jest-dom |
| Config file | `vitest.config.ts` (jsdom, globals, `fileParallelism:false`, setup `src/__tests__/setup.ts`) |
| Test glob | `src/**/*.test.{ts,tsx}` (colocated or in `__tests__/` subdirs; ~78 test files exist) |
| Quick run command | `npx vitest run <path>` (single file/dir) |
| Full suite command | `npm test` (= `vitest run`) |
| E2E | Playwright (`e2e/`, `playwright.config.ts`, dev server port 6809) — `npm run test:e2e` |
| Aggregate gate | `npm run validate` = `type-check && lint && test` |

> No existing tests cover the target components (stats-bar, repo-card, glow, compare/collections clients) — these are Wave-0 gaps if component tests are desired.

### Phase Requirements → Test Map
| Finding | Behavior | Test Type | Automated Command | File Exists? |
|---------|----------|-----------|-------------------|-------------|
| D-01 | Default glow is `light` pre-hydration | unit | assert `GlowProvider` default + layout script string | ❌ Wave 0 |
| D-02 | Page title renders sans, sentence case, no uppercase | unit (render) | `@testing-library` query `<h1>`, assert no `uppercase` class / correct text | ❌ Wave 0 |
| D-03 | Summary strip renders counts; language filter still filters | unit + e2e | render `StatsBar`/strip asserts; Playwright toggles language | ❌ Wave 0 |
| D-04 | Empty state shows title + action; button fires handler | unit (render) | render Compare/Collections empty, `fireEvent.click` action | ❌ Wave 0 |
| D-05 | Category counts use neutral token (no `--destructive` on starred) | unit (render) | assert className/style on count | ❌ Wave 0 |
| D-06 | "No description" italic-muted; ≤3 chips + "+N"; footer `mt-auto` | unit (render) | render `RepoCard` variants, assert classes/text | ❌ Wave 0 |
| D-07 | `next.config.ts` sets `devIndicators` | static | assert config value (or manual dev check) | ❌ Wave 0 |

Because these are visual/CSS changes, the highest-signal automated checks are: (1) `npm run type-check` + `npm run lint` (catches breakage), (2) `@testing-library` render tests asserting the presence/absence of specific classes/text (e.g. no `uppercase`, presence of `italic`, tag count ≤ 3, action button click handlers), and (3) Playwright smoke on the affected routes. Pure "does it glow less" is best verified by a human UAT screenshot pass.

### Sampling Rate
- **Per task commit:** `npx vitest run <changed test dir>` + `npm run type-check`.
- **Per wave merge:** `npm test` (full) + `npm run lint`.
- **Phase gate:** `npm run validate` green + human UAT screenshot review against the review mockups before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `src/components/dashboard/repo-card.test.tsx` — D-06 (desc fallback, tag cap, footer pin) + D-05 colors
- [ ] `src/components/dashboard/stats-bar.test.tsx` (or new summary-strip test) — D-03 strip + language filter
- [ ] `src/components/ui/empty-state.test.tsx` — D-04 shared component
- [ ] `src/components/providers/glow-provider.test.tsx` — D-01 default is `light`
- [ ] Playwright: extend `e2e/smoke.spec.ts` to hit `/compare` and `/collections` empty states
- [ ] No framework install needed — Vitest + Playwright already configured.

## Security Domain

`security_enforcement` posture: this is a **presentation-only** phase — no auth, session, access-control, input-validation, or crypto surface is added or changed.

| ASVS Category | Applies | Note |
|---------------|---------|------|
| V2 Authentication | no | No auth code touched |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | no | No new user inputs (language filter already exists; empty-state actions call existing handlers) |
| V6 Cryptography | no | — |

One thing to preserve: `next.config.ts` sets a CSP (`script-src 'self' 'unsafe-inline'`) required by the inline theme/glow script in `layout.tsx`. The D-01 edit to that inline script (`||'medium'`→`||'light'`) stays within the existing `'unsafe-inline'` allowance — no CSP change needed. The D-07 `devIndicators` edit is dev-only and does not affect the production CSP.

## Package Legitimacy Audit

**Not applicable — this phase installs no external packages.** All work uses existing dependencies (Tailwind v4, lucide-react, shadcn/Radix, next/font). No `npm install` step. If the shared `EmptyState` component (D-04) is built, it uses only in-repo primitives + lucide icons already present.

## Environment Availability

No new external tools/services/runtimes required. Existing toolchain (Node/Next 16 dev server on port 6809, Vitest, Playwright) is already provisioned. Step 2.6 audit: nothing to install.

## Runtime State Inventory

Not a rename/refactor/migration phase — no stored data, service config, OS-registered state, secrets, or build artifacts carry values that this presentation-layer change would invalidate. The glow default lives in `localStorage` (`thegridcn-glow`) and DB settings, but **existing stored values are intentionally preserved** — the default change only affects devices with no stored value. Verified: None beyond the localStorage default noted in D-01.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The sidebar wordmark (`sidebar.tsx:384`) is NOT currently Orbitron (it's a `<span>` inheriting body sans) | D-02 | If it IS styled elsewhere, "keep pixel font on logo" may already hold — verify hero-panel + any wordmark CSS before adding `--font-heading` |
| A2 | Other route clients (scout/trending/settings/security/repos/projects/user-vault) use the same `text-3xl font-bold text-primary` title idiom | D-02 | Under-count of page-title sites; grep to enumerate before Plan B |
| A3 | The strip's filter-toggle relocation is a planner decision, not pre-specified | D-03 | If toggles are silently dropped, dashboard filtering regresses — must be an explicit UAT item |

## Open Questions

1. **D-03 filter-toggle affordance.** The removed stat cards are the only UI to toggle owned/starred/forked source filters. Where do those toggles live post-strip? (Clickable strip counts vs. new source chips in the search row.) — *Recommendation: add source toggle chips to the search/sort row; make the strip display-only per the review mockup.*
2. **D-02 logo font.** Confirm whether the wordmark currently renders in Orbitron; if not, decide whether "keep pixel font on the logo" means adding it. — *Recommendation: apply `--font-heading` to the wordmark span so the identity is explicit and survives the global-rule removal.*
3. **D-07 scope.** Since the pill is a dev-only Next overlay, is any change wanted at all, or just `devIndicators: { position: 'bottom-right' }` to clear dev screenshots? — *Recommendation: reposition (cheap, keeps the tool); document that it never ships to production.*

## Sources

### Primary (HIGH confidence)
- Codebase (verified this session): `globals.css`, `layout.tsx`, `glow-provider.tsx`, `glow-selector.tsx`, `stats-bar.tsx`, `repo-card.tsx`, `compare-client.tsx`, `collections-client.tsx`, `dashboard-client.tsx`, `sidebar.tsx`, `app-shell.tsx`, `next.config.ts`, `vitest.config.ts`, `package.json`
- Screenshots: `docs/Repository design improvements/public/screenshots/{dashboard,compare}.png`
- Design review: `docs/Repository design improvements/RepoVault Design Review.dc.html`

### Secondary (MEDIUM confidence)
- [Next.js devIndicators docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/devIndicators) — `devIndicators: false` and `{ position }` for D-07

## Metadata

**Confidence breakdown:**
- File map (all findings): HIGH — pinned to exact `path:line` in the live tree
- D-01 default sites: HIGH — both locations verified
- D-02 root cause: HIGH — single global rule confirmed; logo-font detail flagged (A1)
- D-03 layout: HIGH; filter affordance: MEDIUM (planner decision)
- D-07 identification: HIGH — framework overlay confirmed by codebase absence + docs
- Validation: HIGH — Vitest/Playwright configs read directly

**Research date:** 2026-07-10
**Valid until:** ~2026-08-10 (stable; only churns if the design system in `globals.css` is refactored)

## RESEARCH COMPLETE
