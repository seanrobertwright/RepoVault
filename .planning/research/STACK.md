# Stack Research

**Domain:** RepoVault — in-app syntax-highlighted file viewer with cyberpunk theme
**Researched:** 2026-03-22
**Confidence:** HIGH

---

## Context: Already Installed and Working

Do NOT re-evaluate or re-install these. They are confirmed present in `package.json` and
have working implementations in the codebase:

| Technology | Version | Role |
|------------|---------|------|
| Next.js | 16.1.6 | App Router framework |
| React / React DOM | 19.2.3 | UI layer |
| TypeScript | ^5 | Type safety |
| Tailwind CSS | ^4.2.1 | Styling (v4, no tailwind.config.ts — inline theme via `@theme`) |
| `@monaco-editor/react` | ^4.7.0 | Code editor (Phase 3 — read/write editing) |
| `shiki` | ^4.0.2 | Syntax highlighting (ALREADY INSTALLED — see `src/lib/shiki.ts`) |
| `react-markdown` | ^10.1.0 | Markdown rendering |
| `react-resizable-panels` | ^4.7.3 | Panel layouts |
| `lucide-react` | ^0.575.0 | Icons |
| `@tanstack/react-virtual` | ^3.13.23 | Virtualization |

**Critically: Shiki is already installed AND already has a working implementation.** The
file `src/lib/shiki.ts` exports `getHighlighter()` and `getLanguageFromPath()`. The blob
page at `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` already calls
`highlighter.codeToHtml()` server-side and passes the resulting HTML to `BlobContent`.
The component `src/components/viewer/code-view.tsx` renders it with line numbers and
URL-hash-based line highlighting (`#L42`, `#L10-L20`).

**No new packages are required for the core file viewer.** The question is how to
configure what exists better.

---

## The Core Question: Monaco vs Shiki for Read-Only Viewing

**Decision: Use Shiki (already in use). Do not switch to Monaco for read-only viewing.**

### Why not Monaco for read-only viewing

Monaco (`@monaco-editor/react`) is already installed for the Phase 3 editor. However:

1. **Bundle weight**: Monaco loads ~2MB of JavaScript even for a read-only instance.
   It is appropriate for the editor because editing justifies that cost. A file viewer
   does not — users open many files while browsing a repo, and paying Monaco's boot cost
   on every file view degrades perceived performance.

2. **Hydration complexity**: Monaco requires `"use client"` and cannot run server-side.
   The current architecture runs Shiki on the server (in the Next.js page component
   which is a Server Component), returning pre-rendered HTML. This means the page is
   immediately readable with no JavaScript execution required on the client — the correct
   pattern for a viewer.

3. **Already solved**: The Shiki implementation is already working. Replacing it with
   Monaco would be a regression in performance, not an improvement.

4. **Monaco read-only mode exists but is wasteful**: Setting `readOnly: true` in Monaco
   Options removes editing but does not reduce bundle size or runtime overhead. The full
   Monaco runtime still loads.

**Verdict: Keep Shiki for the file viewer. Keep Monaco for the editor. They coexist.**

---

## Recommended Stack for New Milestone Work

### No New Packages Needed

All required libraries are already installed. The milestone work is configuration and
component changes, not dependency additions.

### Theme: Switch from `github-dark` to `synthwave-84`

The current `src/lib/shiki.ts` uses `theme: "github-dark"`. This does not match the
app's cyberpunk/synthwave aesthetic.

**`synthwave-84` is bundled in Shiki v4 and is already available without any install.**

Colors in `synthwave-84` that align with the app's neon palette:

| Token Type | synthwave-84 Color | App Neon Variable | Match |
|------------|-------------------|-------------------|-------|
| Functions / methods | `#36f9f6` (cyan) | `--neon-cyan: #00f0ff` | Good — same cyan family |
| Variables | `#ff7edb` (magenta) | `--neon-pink: #ff2d95` | Good — same pink family |
| Keywords | `#fede5d` (gold) | `--neon-yellow: #f0ff00` | Good — both neon yellow |
| Strings | `#ff8b39` (orange) | `--neon-orange: #ff6e27` | Good — same orange family |
| HTML tags | `#72f1b8` (mint) | `--neon-green: #39ff14` | Good — both neon greens |
| Comments | `#848bbd` (muted blue) | `--foreground-muted: #8888aa` | Good match |
| Background | `#262335` (dark purple) | `--background: #0a0a14` | Mismatch — see below |

**Background mismatch**: `synthwave-84` uses `#262335` (medium dark purple). The app
uses `#0a0a14` (near-black). The Shiki-generated `<pre>` background will clash with
the surrounding dark panels.

**Fix**: Override the background color using Shiki's `colorReplacements` option, which
is available in Shiki v4 and does not require any package changes:

```typescript
// src/lib/shiki.ts
html = highlighter.codeToHtml(decoded, {
  lang: language,
  theme: "synthwave-84",
  colorReplacements: {
    // Override the theme background to match app's --background-card
    "#262335": "#16162a",
  },
});
```

This keeps synthwave-84's full token color scheme while matching the container background.
The value `#16162a` is the app's `--background-card` CSS variable, which is the color
used by file viewer panels.

Confidence: HIGH — `colorReplacements` is documented in the official Shiki theme-colors
guide and confirmed present in Shiki v4. The synthwave-84 background `#262335` was
verified from the theme's source JSON in `shikijs/textmate-grammars-themes`.

### Alternative: Custom Cyberpunk Theme JSON

If `synthwave-84` token colors need further tuning (e.g., to use the exact app neon
values), Shiki v4 supports loading a custom TextMate-format theme object:

```typescript
import type { ThemeInput } from "shiki";

const cyberpunkTheme: ThemeInput = {
  name: "repovault-cyberpunk",
  settings: [
    { settings: { background: "#16162a", foreground: "#e0e0ff" } },
    { scope: ["keyword", "storage"], settings: { foreground: "#f0ff00" } },
    { scope: ["string"], settings: { foreground: "#ff6e27" } },
    { scope: ["entity.name.function"], settings: { foreground: "#00f0ff" } },
    { scope: ["variable"], settings: { foreground: "#ff2d95" } },
    { scope: ["comment"], settings: { foreground: "#555577", fontStyle: "italic" } },
    { scope: ["constant"], settings: { foreground: "#b44dff" } },
    { scope: ["entity.name.tag"], settings: { foreground: "#39ff14" } },
  ],
};
```

This is more maintenance burden than using `synthwave-84` with `colorReplacements`.
**Recommendation: Start with `synthwave-84` + background override. Only move to a custom
theme if the token colors need significant adjustment after visual review.**

---

## What NOT to Add

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `react-syntax-highlighter` | Sends entire grammar bundle to client (~800KB+). Defeats server rendering pattern. | `shiki` (already installed, server-side) |
| `prismjs` | Client-side by default; theming requires separate CSS import; grammar quality lower than Shiki's VS Code engine. | `shiki` |
| `highlight.js` | Same client-side limitation; auto-detection is imprecise for TypeScript/TSX. | `shiki` |
| Monaco in read-only mode | ~2MB JS load for every file view. Hydration required. No advantage over pre-rendered Shiki HTML for viewing. | `shiki` (already working) |
| `@shikijs/monaco` integration | Adds Shiki tokenization inside Monaco. Appropriate only when Monaco is the primary display. Not needed here. | N/A — separate concerns |
| Any syntax highlighter package | Shiki is already installed and working. Adding another creates redundancy and version conflicts. | `shiki@^4.0.2` (installed) |

---

## Installation

```bash
# Nothing to install.
# shiki@4.0.2 is already in package.json and node_modules.
```

The theme change (`synthwave-84` + `colorReplacements`) is a pure code change in
`src/lib/shiki.ts`.

---

## Integration Points for the New Milestone

### 1. Theme Update — `src/lib/shiki.ts`

Change `theme: "github-dark"` to `theme: "synthwave-84"` in `getHighlighter()` and in
the `codeToHtml()` call. Add `colorReplacements` to override the background.

The `getHighlighter()` singleton must include `"synthwave-84"` in its `themes` array:

```typescript
highlighterPromise = createHighlighter({
  themes: ["synthwave-84"],  // remove "github-dark"
  langs: [ /* existing list unchanged */ ],
});
```

### 2. Shiki HTML Background CSS Override

Shiki emits a `<pre style="background-color:#262335">`. Even with `colorReplacements`,
confirm the pre's background is overridden. Add a CSS rule as a safety net:

```css
/* In globals.css or the code-view component */
.shiki {
  background-color: transparent !important;
}
```

This ensures the surrounding panel's `bg-[#16162a]` shows through regardless of what
Shiki emits.

### 3. `code-view.tsx` — No Changes Needed Unless UI Consistency Required

The current `CodeView` component already implements line numbers, line highlighting via
URL hash (`#L42`, `#L10-L20`), hover states in neon colors, and scroll-to-line. The
cyberpunk colors (`text-[#555577]`, `hover:text-[#00f0ff]`, `bg-[#1a1a3a]`) are already
present. Only the Shiki theme output changes; the wrapper UI is already consistent.

### 4. Monaco Editor — Separate, Unchanged

The Monaco editor (used in the Phase 3 code editing flow) is unaffected. It uses its
own theme system (`vs-dark` or a custom Monaco theme). The file viewer (Shiki) and the
code editor (Monaco) render in different routes and do not interact.

---

## Shiki v4 API Reference (Confirmed)

These are the APIs the codebase already uses, confirmed against Shiki v4 docs:

```typescript
import { createHighlighter, type Highlighter } from "shiki";

// Singleton initialization
const highlighter = await createHighlighter({
  themes: ["synthwave-84"],
  langs: ["typescript", "javascript", /* ... */],
});

// Rendering with color override
const html = highlighter.codeToHtml(code, {
  lang: "typescript",
  theme: "synthwave-84",
  colorReplacements: {
    "#262335": "#16162a",  // match --background-card
  },
});
```

Shiki v4 requires Node.js >= 20. This project runs on Node.js serverless runtime in
Next.js, not Edge Runtime. No `next.config.ts` changes are needed.

---

## Version Compatibility

| Package | Version | Compatible With | Notes |
|---------|---------|-----------------|-------|
| `shiki` | 4.0.2 | Next.js 16, Node.js >= 20 | Works in Server Components and Route Handlers. Not compatible with Edge Runtime. |
| `synthwave-84` theme | bundled in shiki 4.0.2 | Confirmed present in installed `node_modules/shiki/dist/themes.mjs` | No separate install |
| `@monaco-editor/react` | 4.7.0 | React 19, Next.js 16 | Used for editing only. Do not use for viewing. |

---

## Sources

- `node_modules/shiki/dist/themes.mjs` — confirmed `"synthwave-84"` is bundled (HIGH confidence, direct inspection of installed package)
- `node_modules/shiki/package.json` — confirmed version 4.0.2 (HIGH confidence, direct inspection)
- `src/lib/shiki.ts`, `src/components/viewer/code-view.tsx` — confirmed existing implementation pattern (HIGH confidence, codebase)
- [Shiki v4 blog post](https://shiki.style/blog/v4) — breaking changes: Node >= 20 required, `createdBundledHighlighter` renamed; new features ship in minors (HIGH confidence, official docs)
- [Shiki Theme Colors guide](https://shiki.style/guide/theme-colors) — `colorReplacements` API verified for v4 (HIGH confidence, official docs)
- [Shiki Load Custom Theme guide](https://shiki.style/guide/load-theme) — `ThemeInput` type and custom theme object format (HIGH confidence, official docs)
- [synthwave-84 theme JSON source](https://github.com/shikijs/textmate-grammars-themes/blob/main/packages/tm-themes/themes/synthwave-84.json) — background `#262335`, token colors verified (HIGH confidence, official source repo)
- `src/app/globals.css` — app CSS variable palette confirmed: `--background: #0a0a14`, `--background-card: #16162a`, `--neon-cyan: #00f0ff`, `--neon-pink: #ff2d95`, etc. (HIGH confidence, codebase)

---

*Stack research for: RepoVault — in-app syntax-highlighted file viewer, cyberpunk theme alignment*
*Researched: 2026-03-22*
*Previous milestone stack research: 2026-03-15 (remains valid for existing packages)*
