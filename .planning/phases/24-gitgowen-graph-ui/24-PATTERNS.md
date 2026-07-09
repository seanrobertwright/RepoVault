# Phase 24: GitGowen Graph UI - Pattern Map

**Mapped:** 2026-07-09
**Files analyzed:** 22 new/modified files
**Analogs found:** 17 / 22 (5 renderer-internal files have no in-repo analog — greenfield Pixi code)

## Corrections to RESEARCH.md (verified against source)

1. **nuqs is NOT used anywhere in `src/`** (Pattern 5 / Assumption A5 are wrong). `nuqs@^2.8.9` is in `package.json` but there are zero imports and **no `<NuqsAdapter>` mounted anywhere**. The 6 "consumers" the research cited actually use `useSearchParams` from `next/navigation` (e.g. `src/app/(dashboard)/search/search-client.tsx:4`). Planner must either (a) mount `NuqsAdapter` at the app root as a new task before using `useQueryState`, or (b) follow the existing `useSearchParams` + `router.replace` project pattern. Do not assume nuqs works out of the box.
2. **`src/app/(viewer)/[owner]/[repo]/layout.tsx` is a `"use client"` component**, not an RSC shell — it fetches repo metadata client-side via `useEffect`. Adding the Graph tab is a small edit to its `tabs` array (lines 61-90).
3. **Confirmed (research pitfall 6):** the `tabs` array has NO "Commits" entry (Overview, Code, Issues, Pull Requests, Actions) even though `commits/page.tsx` exists. D-01's "after Commits" requires adding a Commits tab entry too, or a documented deviation.
4. **`useCommitDetail` hook already exists** (`src/hooks/use-commit-detail.ts`) and already fetches the changed-file list (`files[]` with filename/status/additions/deletions/patch) from `/api/github/commits/[sha]`. DRAWER-02's file-list problem (research Open Q2) is already solved — reuse this hook verbatim; do not build a new fetch path.
5. **No existing test dir for `/api/settings/sync`** — `src/app/api/settings/sync/__tests__/` does not exist. Research said "extend existing"; it must be created (use the classify route test as the analog, below).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `src/app/(viewer)/[owner]/[repo]/graph/page.tsx` | route (RSC) | request-response | `src/app/(viewer)/[owner]/[repo]/commits/page.tsx` | role-match (auth/redirect shape; graph reads Prisma not octokit) |
| `src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx` | component (client island) | render | `src/components/editor/code-editor.tsx` | exact (dynamic ssr:false + loading fallback) |
| MODIFY `src/app/(viewer)/[owner]/[repo]/layout.tsx` | layout/nav | render | itself | exact |
| `src/components/graph/use-pixi-app.ts` | hook | lifecycle | — (RESEARCH.md Pattern 1) | none |
| `src/components/graph/use-graph-layout.ts` | hook | transform | `src/lib/graph/layout/` types+spacing (consumed seam) | exact seam |
| `src/components/graph/use-viewport-cull.ts` | hook | transform | — (RESEARCH.md Pattern 2) | none |
| `src/components/graph/scene/dots.ts` | utility (Pixi) | render | — (RESEARCH.md code examples) | none |
| `src/components/graph/scene/edges.ts` | utility (Pixi) | render | — (RESEARCH.md code examples) | none |
| `src/components/graph/scene/chips.ts` / `avatars.ts` / `badges.ts` | utility (Pixi) | render | — | none |
| `src/components/graph/theme-colors.ts` | utility | transform | `src/components/providers/theme-provider.tsx` (theme source) | seam |
| `src/components/graph/CommitDrawer.tsx` | component | request-response | `src/components/ui/sheet.tsx` + `src/hooks/use-commit-detail.ts` | exact |
| `src/components/graph/GraphToolbar.tsx` | component | event-driven | `src/app/(dashboard)/settings/settings-client.tsx` cards (button/toggle idiom) | role-match |
| `src/components/graph/GraphTooltip.tsx` | component | render | — (HTML overlay, trivial) | none |
| `src/components/graph/graph-states.tsx` | component | render | `commits/page.tsx` error/empty blocks | role-match |
| sync-status polling hook | hook | polling | `src/hooks/use-actions.ts` `useRun` + `src/components/security/report-status-poller.tsx` | exact |
| drawer data hook | hook | request-response | `src/hooks/use-commit-detail.ts` | exact (reuse as-is) |
| MODIFY `src/app/api/settings/sync/route.ts` | API route | CRUD | itself (aiDailyCapCents block) | exact |
| MODIFY `src/app/(dashboard)/settings/settings-client.tsx` | component | CRUD | its own `ForkFreshnessCard` (lines 928-1027) | exact |
| `src/app/api/settings/sync/__tests__/route.test.ts` (new) | test | node-env unit | `src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts` | exact |
| unit tests under `src/components/graph/*.test.ts` | test | jsdom unit | same vi.hoisted/mock idiom; pure-logic only (research pitfall 5) | role-match |
| e2e `e2e/graph-*.spec.ts` | test | e2e | existing `playwright.config.ts` (baseURL :6809) | config |
| URL `?c={sha}` state | client util | URL state | `src/app/(dashboard)/search/search-client.tsx` (useSearchParams+router) OR nuqs after adding NuqsAdapter | see Correction 1 |

## Pattern Assignments

### MODIFY `src/app/(viewer)/[owner]/[repo]/layout.tsx` (tab bar, GRAPH-01/D-01)

**Analog:** itself — `"use client"`, 186 lines.

**Tabs array to extend** (lines 61-90). Each entry: `{ href, label, icon, exact?, count?, match? }`:
```tsx
const tabs = [
  { href: `/${owner}/${repo}`, label: "Overview", icon: <BookOpen className="w-4 h-4" />, exact: true },
  { href: `/${owner}/${repo}/tree`, label: "Code", icon: <Code className="w-4 h-4" /> },
  { href: `/${owner}/${repo}/issues`, label: "Issues", icon: <CircleDot className="w-4 h-4" />, count: repoData?.openIssuesCount },
  ...
```
Active-state logic (lines 153-156): `tab.exact ? pathname === tab.href : pathname.startsWith(tab.href)`. Insert `{ href: \`/${owner}/${repo}/commits\`, label: "Commits", icon: <GitCommit .../> }` then the Graph entry after it (D-01). Note: `/commits` href will also match `pathname.startsWith` for `/commits/...` — fine. Content container is `max-w-6xl mx-auto px-6 py-6` (line 183) — the "contained canvas" chrome D-03 refers to.

### `src/app/(viewer)/[owner]/[repo]/graph/page.tsx` (RSC page)

**Analog:** `src/app/(viewer)/[owner]/[repo]/commits/page.tsx` (lines 7-24) for the async-params + auth + redirect shell:
```tsx
export default async function CommitsPage({ params }: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) redirect("/login");
```
Difference: graph page reads Prisma (Commit/Branch/GitTag/CommitClassification/CommitLayout/SyncState scoped by `repo.userId === session.user.id`) instead of octokit, then renders the dynamic client panel with data as props. Repo-ownership scoping pattern from `src/app/api/sync/repo/[owner]/[name]/status/route.ts` lines 34-41:
```ts
const fullName = `${owner}/${name}`;
const repo = await prisma.repo.findFirst({
  where: { fullName, userId: session.user.id },
  select: { id: true },
});
if (!repo) return NextResponse.json({ error: "Repo not found" }, { status: 404 });
```

### `CommitGraphPanel` dynamic import (ssr:false)

**Analog:** `src/components/editor/code-editor.tsx` lines 1-12 — the project's only `dynamic({ssr:false})` usage:
```tsx
"use client";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[400px] bg-background">
      <Loader2 className="w-5 h-5 text-primary animate-spin" />
    </div>
  ),
});
```
Note the file itself is `"use client"` — `dynamic({ssr:false})` must be called from a client component in Next 16. So: RSC `page.tsx` → thin `"use client"` wrapper doing the dynamic import → CommitGraphPanel. Replace the Loader2 fallback with the GRAPH-02 skeleton.

### Layout data seam (`use-graph-layout.ts`)

**Analog (consumed contract):** `src/lib/graph/layout/types.ts` + `spacing.ts` — import from the barrel `@/lib/graph/layout`:
```ts
// types.ts lines 20-39
export interface Position { sha: string; laneIdx: number; row: number; unreachable: boolean; }
export interface Edge { childSha: string; parentSha: string; parentIndex: number; fromLane: number; toLane: number; }
export interface LayoutResult { positions: Position[]; edges: Edge[]; laneCount: number; }
// spacing.ts lines 10-16
export const LAYOUT_SPACING = {
  laneWidth: 24, rowHeight: 32, nodeRadius: 6, edgeStrokeWidth: 2, laneGutter: 16,
} as const;
```
`Edge` has no row info — join child/parent rows via a `Map<sha, Position>` (confirms research A4). `Position.unreachable` is the D-08/09/10 filter flag. **Discipline:** ESLint no-restricted-imports guards `src/lib/graph/layout/` — never import Pixi/React there; all renderer code lives in `src/components/graph/`.

### `src/components/graph/CommitDrawer.tsx` (DRAWER-01…09)

**Analog 1 — shell:** `src/components/ui/sheet.tsx`. Radix Dialog; `SheetContent` defaults `side="right"` (line 50), Esc + focus trap free via Radix (`DRAWER-05`). Compose:
```tsx
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
<Sheet open={!!sha} onOpenChange={(open) => { if (!open) clearSha(); }}>
  <SheetContent side="right" className="sm:max-w-xl overflow-y-auto">...</SheetContent>
</Sheet>
```
Default width is `sm:max-w-sm` (line 63) — override via className for commit detail.

**Analog 2 — data:** `src/hooks/use-commit-detail.ts` (entire file, 60 lines) — REUSE, don't rewrite. Already returns message, author (name/date/avatar_url/login), committer, stats, `files[]` (filename/status/additions/deletions/patch), html_url; `enabled: !!sha` gates fetch-on-open; `staleTime: 5 * 60 * 1000`:
```ts
export function useCommitDetail(owner: string, name: string, sha: string | null, ...) {
  return useQuery<CommitDetail>({
    queryKey: ["commit-detail", owner, name, sha],
    queryFn: async () => {
      const res = await fetch(`/api/github/commits/${sha}?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`, { credentials: "include" });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error || `Error ${res.status}`); }
      return res.json();
    },
    enabled: !!sha,
```
Classification badges/explanation (DRAWER-03/07) come from the RSC-provided `CommitClassification` data (types/domains are JSON strings — `JSON.parse` with fallback).

### `?c={sha}` URL state (DRAWER-06)

**Analog:** `src/app/(dashboard)/search/search-client.tsx` (and 5 siblings) — `useSearchParams` + `useRouter` from `next/navigation` is the current project standard (see Correction 1). If the planner opts for nuqs (dep already installed), add a task to mount `<NuqsAdapter>` at the app root first — it does not exist today. Validate sha with `/^[0-9a-f]{7,40}$/` before use (security V5).

### Sync-status polling (D-05, GRAPH-02)

**Analog 1 — conditional refetchInterval:** `src/hooks/use-actions.ts` lines 39-53 (`useRun`) — poll only while active, stop when idle:
```ts
return useQuery({
  queryKey: ["run", owner, repo, runId],
  queryFn: () => apiFetch(actionsUrl(`runs/${runId}`, { owner, repo })),
  refetchInterval: (query) => {
    const data = query.state.data;
    if (!data) return false;
    if ((data as { status: string }).status === "in_progress" || (data as { status: string }).status === "queued") {
      return document.visibilityState === "hidden" ? 30000 : 5000;
    }
    return false;
  },
  refetchIntervalInBackground: true,
});
```
Adapt: poll `GET /api/sync/repo/[owner]/[name]/status` (returns `{status, progress, total, lastError}`; synthetic `"idle"` when never synced — see route lines 54-62) every 1-2s while `status === "running"`.

**Analog 2 — on-complete side effect:** `src/components/security/report-status-poller.tsx` lines 17-32 — `useRef` notified-guard + `queryClient.invalidateQueries` when status flips to completed/failed. This is the D-06 auto-append trigger pattern:
```tsx
useEffect(() => {
  if (!data || notified.current) return;
  if (data.status === "completed") {
    notified.current = true;
    queryClient.invalidateQueries({ queryKey: ["security-reports"] }).then(() => onComplete(...));
  } else if (data.status === "failed") { ... }
}, [data, ...]);
```

**Force-refresh (D-07):** `POST /api/sync/repo/[owner]/[name]` — existing, returns `202 {jobId}`, `409 {error, existingJobId}` on in-flight (route lines 43-58). Handle 409 by just starting to poll.

**Staleness gate (D-04):** `src/lib/graph/sync/auto-trigger.ts` `shouldAutoSync(userId, owner, name)` — exists, reads `graphStalenessMs`, honors the `0 === Never` sentinel (lines 30-33), server-side (Prisma) so call it in the RSC page and pass the verdict as a prop (confirms research A6).

### Theming (`theme-colors.ts`, GRAPH-11/D-12)

**Analog:** `src/components/providers/theme-provider.tsx`. Theme is stamped on `document.documentElement.dataset.theme` (line 59), so `getComputedStyle(document.documentElement)` reflects new tokens synchronously after a switch. Subscribe via the exported `useTheme()` (lines 74-80) — re-run `readLaneColors()` in an effect keyed on `theme`. `THEMES`/`ThemeId` exported at lines 14-23 (6 ids: tron, ares, clu, athena, aphrodite, poseidon). Conversion utility itself: RESEARCH.md Pattern 3 (Canvas2D trick; culori for jsdom tests).

### MODIFY `src/app/api/settings/sync/route.ts` (SETTING-02)

**Analog:** itself — mirror the `aiDailyCapCents` blocks exactly:
- GET (add after line 25): `graphStalenessMs: settings?.graphStalenessMs ?? 300000,`
- PUT validate-or-400 (lines 70-82 idiom):
```ts
if (
  typeof body.aiDailyCapCents === "number" &&
  Number.isInteger(body.aiDailyCapCents) &&
  body.aiDailyCapCents >= 0 && body.aiDailyCapCents <= 100_000
) {
  update.aiDailyCapCents = body.aiDailyCapCents;
} else if (body.aiDailyCapCents !== undefined) {
  return NextResponse.json({ error: "..." }, { status: 400 });
}
```
Also extend the `update` type literal (line 38) and both JSON response objects (GET lines 15-27, PUT lines 93-105). Auth guard is the standard `const session = await auth(); if (!session?.user?.id) return 401` (lines 5-9). Column exists in schema (`graphStalenessMs @default(300000)`) — no migration.

### MODIFY `src/app/(dashboard)/settings/settings-client.tsx` (staleness card)

**Analog:** its own `ForkFreshnessCard`, lines 928-1027 — the cleanest select-preset card. Structure to clone:
- Local state: `value/loading/saving/saved` (lines 929-932)
- Load on mount: `fetch("/api/settings/sync")` GET, read field, defaults on failure (lines 934-949)
- `handleChange`: optimistic set → PUT `{ graphStalenessMs: newValue }` → `setSaved(true)` + 2s timeout, revert on error (lines 951-970)
- Render: `Card/CardHeader` with icon in `p-2 bg-primary/10 rounded-lg`, `<select>` of preset options, `Check` "Saved" flash + `Loader2` while saving (lines 972-1026)

Presets per research: 1m/5m/15m/1h/Never(0). Register the new card in the page body near `<GitHubSyncCard />` (line 205).

### `src/app/api/settings/sync/__tests__/route.test.ts` (new — node env)

**Analog:** `src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts` lines 1-40:
```ts
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, findFirstMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findFirstMock: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/prisma", () => ({ prisma: { repo: { findFirst: findFirstMock } } }));
import { POST } from "@/app/api/classify/repo/[owner]/[name]/route";
```
Key idioms: `// @vitest-environment node` pragma first line; `vi.hoisted` for mocks; mock `@/lib/auth` + `@/lib/prisma`; import the handler after mocks; params as `{ params: Promise.resolve({...}) }`. For the settings route mock `prisma.userSettings.{findUnique,upsert}`.

### Empty/error states (`graph-states.tsx`, GRAPH-12)

**Analog:** `commits/page.tsx` lines 38-48 (error) and 118-122 (empty):
```tsx
<div className="text-center py-16">
  <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">Failed to load commits</h2>
  <p className="text-foreground-muted text-sm">Could not fetch commit history for {owner}/{repo}</p>
</div>
```
(Newer dashboard code uses `text-muted-foreground` tokens — prefer the semantic tokens from settings-client over the legacy `text-foreground-muted`/`neon-*` classes.) Rate-limit state: read `lastError` from the status endpoint; `GitHubRateLimitedError.resetAtMs` per research.

## Shared Patterns

### API auth + repo-ownership guard
**Source:** `src/app/api/sync/repo/[owner]/[name]/status/route.ts` lines 28-41
**Apply to:** any new API route (optional graph refetch endpoint), and the RSC page's Prisma reads.
```ts
const session = await auth();
if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const { owner, name } = await params;   // params is a Promise in Next 16
const repo = await prisma.repo.findFirst({ where: { fullName: `${owner}/${name}`, userId: session.user.id }, select: { id: true } });
if (!repo) return NextResponse.json({ error: "Repo not found" }, { status: 404 });
```

### API error handling
**Source:** same file, lines 70-74 — outer try/catch, `console.error` with route label, sanitized message:
```ts
} catch (err) {
  console.error("GET /api/sync/repo/status error:", err);
  const message = err instanceof Error ? err.message : String(err);
  return NextResponse.json({ error: message }, { status: 500 });
}
```

### react-query defaults
**Source:** `src/components/providers/query-provider.tsx` — app-wide `QueryClientProvider` already mounted with `staleTime: 5m`, `refetchOnWindowFocus: false`. Graph queries can rely on it; pass RSC data via `initialData`.

### Client fetch idiom
**Source:** `use-commit-detail.ts` lines 47-55 — `fetch(url, { credentials: "include" })`, non-ok → parse error body with `.catch(() => ({}))` fallback, throw `Error(data.error || \`Error ${res.status}\`)`.

## No Analog Found

Files with no close in-repo match (use RESEARCH.md patterns — they are complete for these):

| File | Role | Data Flow | Reason / Source |
|------|------|-----------|-----------------|
| `use-pixi-app.ts` | hook | WebGL lifecycle | First Pixi code in repo. RESEARCH.md Pattern 1 (AbortController + full destroy) is the spec. |
| `use-viewport-cull.ts` | hook | virtualization | RESEARCH.md Pattern 2 (row-window math). |
| `scene/dots.ts`, `edges.ts`, `chips.ts`, `avatars.ts`, `badges.ts` | Pixi scene | render | RESEARCH.md Code Examples (v8 API: `eventMode`, `.stroke({...})`, `bezierCurveTo`). |
| `GraphTooltip.tsx` | component | render | Trivial HTML overlay; use standard `text-muted-foreground`/`bg-card` tokens. |

## Metadata

**Analog search scope:** `src/app/(viewer)/`, `src/app/(dashboard)/`, `src/app/api/`, `src/components/`, `src/hooks/`, `src/lib/graph/`
**Files read:** 15 (layout.tsx, sheet.tsx, theme-provider.tsx, settings/sync route, sync status route, sync POST route, spacing/types/index, code-editor.tsx, use-commit-detail.ts, report-status-poller.tsx, commits/page.tsx, query-provider.tsx, auto-trigger.ts, settings-client excerpt, classify route test excerpt, use-actions excerpt)
**Pattern extraction date:** 2026-07-09
