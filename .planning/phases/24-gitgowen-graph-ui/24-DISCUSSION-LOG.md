# Phase 24: GitGowen Graph UI - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-09
**Phase:** 24-gitgowen-graph-ui
**Areas discussed:** Graph tab URL & placement, Stale-data first-visit behavior, Rewritten-history toggle UX, Theme-driven lane colors, Real-repo UAT target, Renderer integration style

---

## Graph tab URL & placement

| Option | Description | Selected |
|--------|-------------|----------|
| Inside existing viewer | `src/app/(viewer)/[owner]/[repo]/graph/` → `/{owner}/{repo}/graph`, reuses layout shell (recommended) | |
| Literal `/repo/...` route | Matches GRAPH-01 string verbatim, parallel layout | |
| You decide | Claude's discretion | ✓ |

**User's choice:** You decide — Claude's discretion, working default is the viewer-integrated route.

| Option | Description | Selected |
|--------|-------------|----------|
| "Graph" after Commits | Conceptual siblings (recommended) | ✓ |
| First tab | Flagship placement | |
| Different label | e.g. "History", "GitGowen" | |

| Option | Description | Selected |
|--------|-------------|----------|
| Independent, no cross-links | Smallest scope; DRAWER-09 is the only mandated cross-link (recommended) | ✓ |
| Light cross-links | Commits tab ↔ graph via `?c={sha}` | |
| You decide | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Full-bleed | Canvas fills tab area edge-to-edge, overlaid controls (recommended) | |
| Contained | Standard content container with padding/card chrome, matching other tabs | ✓ |

**Notes:** User overrode the full-bleed recommendation — graph should match the other tabs' chrome.

---

## Stale-data first-visit behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Stale-while-revalidate | Instant paint of existing graph + background sync + subtle indicator (recommended) | ✓ |
| Hold skeleton until fresh | Always-fresh, slower perceived load | |

| Option | Description | Selected |
|--------|-------------|----------|
| Poll sync-status endpoint | 1–2s while active, stops when idle (recommended) | ✓ |
| SSE/streaming | Real-time, new infra | |

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-append silently | Safe under D-01 lock-and-append; view never shifts (recommended) | ✓ |
| "N new commits" pill | Updates on click | |

| Option | Description | Selected |
|--------|-------------|----------|
| Toolbar refresh button | Forces sync regardless of staleness (recommended) | ✓ |
| Staleness-only | Minimal UI | |

---

## Rewritten-history toggle UX

| Option | Description | Selected |
|--------|-------------|----------|
| Graph toolbar | Per-view lens next to refresh button (recommended) | ✓ |
| Settings page | Persistent preference | |
| Both | Toolbar toggle + persisted setting | |

| Option | Description | Selected |
|--------|-------------|----------|
| Ghosted | Reduced opacity, dashed strokes (recommended) | ✓ |
| Full-color + glyph | "Rewritten" marker on dot | |

| Option | Description | Selected |
|--------|-------------|----------|
| Ephemeral | Resets to hidden each visit; honors default-hidden pitfall #2 (recommended) | ✓ |
| Per-repo localStorage | Survives reloads | |

| Option | Description | Selected |
|--------|-------------|----------|
| Fully interactive | Clickable → drawer + `?c={sha}`, tooltips work (recommended) | ✓ |
| Display-only | Visible but inert | |

---

## Theme-driven lane colors

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse `--chart-1..5` | Cycled by laneIdx mod 5; consistent with dashboard charts (recommended) | ✓ |
| Dedicated `--graph-lane-1..8` | More distinct lanes, 6×8 new palette design | |

| Option | Description | Selected |
|--------|-------------|----------|
| Runtime getComputedStyle | oklch→hex once per theme switch; CSS is single source of truth (recommended) | ✓ |
| Parallel TS theme→hex map | Simpler for Pixi, palette drift risk | |

| Option | Description | Selected |
|--------|-------------|----------|
| Fixed semantic badge colors | feat/fix/docs keep meaning across themes (recommended) | ✓ |
| Theme-derived badges | Maximally cohesive, meaning shifts per theme | |

| Option | Description | Selected |
|--------|-------------|----------|
| Shape-distinct tags | Branch = rounded rect in lane color; tag = pointed/label shape, muted family (recommended) | ✓ |
| Color-family-distinct only | Same shape, reserved gold/amber family | |

---

## Real-repo UAT target

| Option | Description | Selected |
|--------|-------------|----------|
| Split by risk | Throwaway repo for destructive tests + real repo for authentic history (recommended) | ✓ |
| One throwaway repo | Synthetic history for everything | |
| RepoVault's own repo | Scratch branch for force-push | |

| Option | Description | Selected |
|--------|-------------|----------|
| Claude picks public repos | ~2–5k and ~10k+ commit repos chosen at UAT time (recommended) | ✓ |
| User names repos | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Configured provider, low cap | Small repo, trivial spend, proves the cap trips (recommended) | ✓ |
| Local AI only | Zero spend | |

| Option | Description | Selected |
|--------|-------------|----------|
| Conversational /gsd-verify-work | User drives, Claude walks the checklist (recommended) | ✓ |
| Hybrid | Browser-skill automation + user for physical checks | |

---

## Renderer integration style

| Option | Description | Selected |
|--------|-------------|----------|
| Vanilla Pixi.js v8 | Imperative lifecycle in one 'use client' component; easier GRAPH-13 leak-free control; resolves roadmap-text conflict (recommended) | ✓ |
| @pixi/react | Declarative per original Phase 19 text; reconciler owns lifecycles | |

| Option | Description | Selected |
|--------|-------------|----------|
| HTML overlay tooltips | Positioned from Pixi hit events; free CSS theming, crisp text (recommended) | ✓ |
| In-canvas Pixi tooltips | One scene, hand-built themed text | |

| Option | Description | Selected |
|--------|-------------|----------|
| Semantic zoom | Chips/avatars/badges fade below threshold; dots+strokes stay (recommended) | ✓ |
| Uniform scaling | Everything shrinks together | |

---

## Claude's Discretion

- Graph route location (user answered "you decide") — working default: `src/app/(viewer)/[owner]/[repo]/graph/`.
- Theme-switch recolor mechanics, semantic-zoom thresholds, tooltip positioning, oklch→hex utility, sync-status endpoint shape, dependency version pinning.

## Deferred Ideas

- Commits tab ↔ graph cross-linking via `?c={sha}` — considered, explicitly not adopted this phase.
