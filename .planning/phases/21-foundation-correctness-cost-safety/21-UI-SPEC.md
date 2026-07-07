---
phase: 21
slug: foundation-correctness-cost-safety
status: approved
shadcn_initialized: true
preset: base-nova
created: 2026-07-07
reviewed_at: 2026-07-07
---

# Phase 21 — UI Design Contract

> Visual and interaction contract for the ONE user-visible surface in this otherwise backend-correctness phase: the **rate-limit inline message with a live retry-at countdown** (FOUND-05), shown in place of the existing empty-state in the search and trending panels. Plus a small forward-contract note for the FOUND-03/04 sync-pause informational message.
>
> This phase introduces **no new UI infrastructure**. It reuses the existing synthwave design system, the existing empty-state slot, existing tokens, and the existing lucide icon set. Do NOT design new screens. Do NOT duplicate the graph's own rate-limit UI (GRAPH-12 → Phase 24).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | shadcn (already initialized — `components.json` present) |
| Preset | `base-nova` (style), baseColor `neutral`, cssVariables `true` |
| Component library | base-nova + bespoke Tailwind components (6-theme synthwave system, `src/app/globals.css`) |
| Icon library | lucide (`lucide-react`) |
| Font | Rajdhani (`--font-sans`, body), Orbitron (`--font-heading`), Fira Code (`--font-mono`) |

**Detected, do NOT re-specify:** 6 themes (default/cyan, red, amber, gold, pink, + more) each redefine `--primary`, `--card`, `--destructive`, `--chart-1..5`, and glow tokens via oklch. All tokens below are theme-agnostic CSS variables that already resolve correctly in every theme — the rate-limit component MUST use tokens, never hardcoded hex/oklch.

---

## Scope: Components This Phase Builds

| Component | Where | New or Reused |
|-----------|-------|---------------|
| Rate-limit inline message + live countdown | In place of the empty-state in the search **Repositories** tab (`search-client.tsx`, the `items.length === 0` slot ~L207) and the trending **Trending on GitHub** section (`trending-client.tsx`, the `explore.length === 0` slot ~L468) | **New**, but composed entirely from existing tokens/icons. One small shared component recommended (e.g. `RateLimitNotice`) to avoid divergence between the two panels. |
| Live countdown ticker | Inside the above component | **New** — no existing countdown/timer component in the codebase (`src/lib/format.ts` only has *past* relative-time `timeAgo`; not reusable for a future countdown). Small `useEffect` + `setInterval(1000)` inline. |
| Sync-pause informational styling | Forward contract only — no consumer exists yet (graph sync-status UI is Phase 24) | **Note only, builds nothing this phase.** |

**Out of scope (do not build):** toast/modal variants (CONTEXT locks *inline*), the genuine-empty state (unchanged), any graph rate-limit banner (GRAPH-12/Phase 24), a retry mechanism beyond re-triggering the panel's existing fetch.

---

## Spacing Scale

Tailwind utility scale already in use across both panels (4px base grid). Reuse these exact values for the rate-limit component so it matches the empty-state it replaces.

| Token | Value | Usage in this component |
|-------|-------|--------------------------|
| xs | 4px (`gap-1`) | icon-to-countdown micro-gap |
| sm | 8px (`gap-2` / `mb-2`) | icon-to-heading gap, heading-to-body gap |
| md | 16px (`mb-4`, `px-4`) | icon-to-text block, horizontal inset |
| lg | 24px (`py-6`) | inline-banner vertical padding (search-tab variant, matches L200 warning banner `px-4 py-3`→ use `py-6` for the centered variant) |
| 3xl | 64px (`py-16`) | vertical padding for the trending centered empty-slot variant (matches existing empty-state at L387/L469) |

Exceptions: none. The trending variant reuses the existing `py-16` centered-card block; the search variant reuses the existing `py-12` centered slot. Do NOT introduce new spacing values.

---

## Typography

Reuse the exact type ramp of the existing empty-states (do not introduce new sizes/weights).

| Role | Size | Weight | Line Height | Applied to |
|------|------|--------|-------------|------------|
| Heading | 16px (base, `font-medium`) | 500 | 1.5 | Rate-limit heading ("GitHub rate limit reached") — mirrors existing empty-state `<h3 className="text-foreground font-medium">` |
| Body | 14px (`text-sm`) | 400 | 1.5 (`leading-relaxed` acceptable) | Explanatory sentence + countdown line, `text-muted-foreground` |
| Countdown value | 14px (`text-sm`) inline, `font-mono` (`--font-mono` / Fira Code) | 500 | 1.5 | The live `mm:ss` value only — tabular mono prevents width jitter as digits tick |

Two weights only: 400 (body) + 500 (`font-medium` heading & countdown value). No bold, no new sizes.

---

## Color

RepoVault's 60/30/10 already established by the theme system; the rate-limit component consumes it, it does not redefine it.

| Role | Token | Usage |
|------|-------|-------|
| Dominant (60%) | `--background` | Page/panel background behind the notice |
| Secondary (30%) | `--card` | The notice's own surface (`bg-card`), matching existing empty-state cards |
| Accent (10%) | `--primary` | Reserved — see list below. NOT used for the rate-limit notice body. |
| **Degraded / warning** | **`--chart-4`** | **The rate-limit notice** — icon (`text-chart-4`), border (`border-chart-4/30`), optional tint (`bg-chart-4/5`). This is the app's ESTABLISHED warning semantic (`toast.tsx` `type:"warning"` → `text-chart-4` + `border-chart-4/30`). |
| Destructive (error) | `--destructive` / `red-400`/`red-500` | Genuine failures ONLY (e.g. search-client L175 "Search failed", trending L311 error state). MUST NOT be used for rate-limit — a rate limit is a recoverable degraded state, not a failure. |

**Accent (`--primary`) reserved for:** primary CTAs (Search button, active tab underline/text, focus rings `focus:ring-primary`), links/repo titles (`text-primary`), the "Try again" action link when the countdown elapses. Never applied to the rate-limit warning body itself.

**The three-way distinction this phase must preserve (the entire point of FOUND-05):**

| State | Token / treatment | Icon | Signals |
|-------|-------------------|------|---------|
| Genuine empty (unchanged) | `text-muted-foreground`, neutral border (`border-gray-700/50` or none) | none / existing | "No results — nothing matched." |
| **Rate-limited (new)** | **`chart-4`** warning (`text-chart-4`, `border-chart-4/30`, `bg-card`) | `AlertCircle` or `Clock` (lucide, `w-10 h-10 text-chart-4`) | "Temporarily blocked, self-heals — here's when." |
| Genuine error (unchanged) | `red-400`/`destructive` | `AlertCircle` red | "Something failed." |

---

## Rate-Limit Notice — States & Behavior

### States

| State | Trigger | Render |
|-------|---------|--------|
| `counting` | API returned `{ rateLimited: true, resetAt }` and `resetAt*1000 > Date.now()` | Heading + body + **live countdown** ticking down every 1s. No action button. |
| `elapsed` | Countdown reaches 0 (or `resetAt` already in the past on mount) | Swap countdown line for a "Try again" action that re-triggers the panel's existing fetch (`fetchTrending(...)` / re-submit search). Icon may switch `AlertCircle`→`Clock` or stay. |

### Copywriting Contract

| Element | Copy |
|---------|------|
| Heading | `GitHub rate limit reached` |
| Body (counting) | `Too many requests to GitHub right now. Results will be available again in {countdown}.` |
| Countdown value | `{mm:ss}` under 1 hour (e.g. `04:37`); `{H}h {mm}m` at ≥ 1 hour (e.g. `1h 03m`); `{ss}s` under 1 minute (e.g. `42s`) |
| Body (elapsed) | `You can try again now.` |
| Primary CTA (elapsed only) | `Try again` — text/link in `text-primary`, re-runs the existing fetch; no new endpoint |
| Empty state (UNCHANGED — genuine no-results) | Search tab: `No results found for this tab.` · Trending: heading `No trending repos found` / body `GitHub's trending data is temporarily unavailable. Try refreshing in a few minutes.` |
| Error state (UNCHANGED — genuine failure) | Existing `Search failed` / trending error block — keep red/destructive |
| Destructive confirmation | Not applicable — this phase has no destructive user actions in its UI surface |

Voice reference (already in codebase, keep consistent): trending toast `GitHub rate limit reached. Try again in {N} minutes.` (`trending-client.tsx` L254).

### Countdown Timing Behavior (prescriptive)

1. **Unit conversion:** `resetAt` from the API is epoch **seconds** (`GitHubApiError.rateLimitReset`). Compute `resetMs = resetAt * 1000`. (Pitfall 2 in RESEARCH — a missed `*1000` gives a ~0ms or ~50-year countdown.)
2. **Remaining:** `remaining = Math.max(0, resetMs - Date.now())`, recomputed against `Date.now()` each tick (do NOT decrement a stored counter — drift-free and survives tab-throttling).
3. **Tick:** `setInterval(…, 1000)`. Clear the interval on unmount AND when `remaining` hits 0. Never leave a live interval running.
4. **Elapsed on mount:** if `resetMs <= Date.now()` when the notice first renders, skip `counting` entirely → render `elapsed` with the `Try again` action.
5. **Format:** mono (`font-mono`) tabular for the numeric value to avoid horizontal jitter; zero-pad seconds/minutes (`04:07`, not `4:7`).
6. **No auto-refetch:** on reaching 0, do NOT auto-fetch (avoids a thundering retry against a still-limited API). Show `Try again` and let the user trigger it.
7. **SSR safety:** these are `"use client"` panels; guard the initial `Date.now()` so server/client first paint agree (render a static "shortly" fallback until mounted if needed).

---

## Secondary Note — Sync-Pause Informational Message (FOUND-03/04)

**No component is built this phase.** There is currently no client consumer of `GET /api/sync/repo/[owner]/[name]/status` (the graph sync-status UI lands in Phase 23-24). This is a **forward visual contract** so that consumer renders the informational pause distinctly from a real failure.

The status route returns the tuple `{ status, progress, total, lastError }`. FOUND-04 writes an **informational** `lastError` (`Rate limited, resuming at HH:MM`) while `status` stays `"running"` (never `"failed"`).

**Contract for the future consumer:**

| Tuple | Meaning | Visual treatment |
|-------|---------|------------------|
| `status:"running"` + `lastError` starts with `Rate limited` | Informational pause, sync will resume | Warning tone: `text-chart-4` message + `Clock`/`AlertCircle` (chart-4) icon. Keep the running/progress affordance visible (e.g. spinner or progress bar stays). MUST NOT read as an error. |
| `status:"failed"` + `lastError` | Real failure | Destructive tone: `red-400`/`destructive`, stop-state icon. |
| `status:"running"` + `lastError == null` | Normal in-progress | No message. |

The distinction is driven by the `(status, lastError)` tuple + the `Rate limited` prefix — no schema field, no new component. Copy for the informational message is fixed server-side as `Rate limited, resuming at HH:MM`.

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none new this phase (reuses existing tokens + lucide only) | not required |
| `@thegridcn` (`https://thegridcn.com/r/{name}.json`, configured since Phase 10) | **none this phase** — FOUND-05 pulls no new blocks | not triggered (no new third-party block enters the contract) |

No `shadcn view`/vetting gate runs because this phase installs zero new registry blocks. If the executor decides to pull any `@thegridcn` block, the vetting gate must be run before it enters the contract.

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS
- [ ] Dimension 2 Visuals: PASS
- [ ] Dimension 3 Color: PASS
- [ ] Dimension 4 Typography: PASS
- [ ] Dimension 5 Spacing: PASS
- [ ] Dimension 6 Registry Safety: PASS

**Approval:** pending
