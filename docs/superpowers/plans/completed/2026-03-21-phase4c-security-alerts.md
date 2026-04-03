# Phase 4C: Security Alerts + Overview — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-repo security tab with overview dashboard, Dependabot/code scanning/secret scanning alert management, and security advisories.

**Architecture:** New `security` directory under repo routes. Replaces existing monolithic `/api/github/security/route.ts` with split routes per alert type. Shared `AlertList` and `AlertDetail` components with type-specific extensions. New "Security" tab in repo layout.

**Tech Stack:** Next.js App Router, React Query, Octokit REST, Lucide icons, cyberpunk theme

**Spec:** `docs/superpowers/specs/2026-03-21-phase4-complete-coverage-design.md`

---

## File Structure

### API Routes (8 files)
- `src/app/api/github/security/dependabot/route.ts` — GET alerts list (replaces existing route.ts)
- `src/app/api/github/security/dependabot/[number]/route.ts` — GET detail / PATCH dismiss
- `src/app/api/github/security/code-scanning/route.ts` — GET alerts list
- `src/app/api/github/security/code-scanning/[number]/route.ts` — GET detail / PATCH dismiss
- `src/app/api/github/security/secret-scanning/route.ts` — GET alerts list
- `src/app/api/github/security/secret-scanning/[number]/route.ts` — GET detail / PATCH resolve
- `src/app/api/github/security/advisories/route.ts` — GET list / POST draft
- `src/app/api/github/security/advisories/[ghsa]/route.ts` — GET detail / PATCH update

### Hooks (2 files)
- `src/hooks/use-security.ts` — hooks for all 3 alert types
- `src/hooks/use-advisories.ts` — advisory CRUD hooks

### Components (10 files)
- `src/components/security/security-overview.tsx` — Dashboard with summary cards
- `src/components/security/severity-badge.tsx` — Reusable severity indicator
- `src/components/security/alert-filters.tsx` — Filter bar
- `src/components/security/alert-list.tsx` — Generic alert list
- `src/components/security/alert-detail.tsx` — Generic alert detail
- `src/components/security/dependabot-alert-detail.tsx` — Dependabot-specific fields
- `src/components/security/secret-scanning-alert-detail.tsx` — Secret-specific fields
- `src/components/security/advisory-list.tsx` — Advisory list
- `src/components/security/advisory-detail.tsx` — Advisory detail view
- `src/components/security/advisory-form.tsx` — Advisory create/edit form

### Pages (10 files)
- `src/app/(viewer)/[owner]/[repo]/security/page.tsx` — Overview
- `src/app/(viewer)/[owner]/[repo]/security/dependabot/page.tsx` — Dependabot list
- `src/app/(viewer)/[owner]/[repo]/security/dependabot/[number]/page.tsx` — Dependabot detail
- `src/app/(viewer)/[owner]/[repo]/security/code-scanning/page.tsx` — Code scanning list
- `src/app/(viewer)/[owner]/[repo]/security/code-scanning/[number]/page.tsx` — Code scanning detail
- `src/app/(viewer)/[owner]/[repo]/security/secret-scanning/page.tsx` — Secret scanning list
- `src/app/(viewer)/[owner]/[repo]/security/secret-scanning/[number]/page.tsx` — Secret scanning detail
- `src/app/(viewer)/[owner]/[repo]/security/advisories/page.tsx` — Advisory list
- `src/app/(viewer)/[owner]/[repo]/security/advisories/new/page.tsx` — Draft advisory
- `src/app/(viewer)/[owner]/[repo]/security/advisories/[ghsa]/page.tsx` — Advisory detail

### Navigation (1 modification)
- `src/app/(viewer)/[owner]/[repo]/layout.tsx` — Add Security tab

---

## Chunk 1: API Routes + Hooks

### Task 1: Dependabot API Routes

**Files:**
- Create: `src/app/api/github/security/dependabot/route.ts`
- Create: `src/app/api/github/security/dependabot/[number]/route.ts`

- [ ] **Step 1: Create Dependabot list route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const state = (req.nextUrl.searchParams.get("state") as "open" | "dismissed" | "fixed") || "open";
  const severity = req.nextUrl.searchParams.get("severity") || undefined;
  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");

  try {
    const { data } = await octokit.rest.dependabot.listAlertsForRepo({
      owner,
      repo,
      state,
      severity: severity as "low" | "medium" | "high" | "critical" | undefined,
      page,
      per_page,
    });

    return NextResponse.json({
      alerts: data,
      hasMore: data.length >= per_page,
    });
  } catch (error: any) {
    if (error.status === 404) {
      return NextResponse.json({ alerts: [], hasMore: false, unavailable: true });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Create Dependabot detail + dismiss route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { number } = await params;
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo || !number) {
    return NextResponse.json({ error: "owner, repo, and number required" }, { status: 400 });
  }

  const { data } = await octokit.rest.dependabot.getAlert({
    owner,
    repo,
    alert_number: Number(number),
  });

  return NextResponse.json(data);
});

export const PATCH = withGitHubSession(async (req, octokit, { params }) => {
  const { number } = await params;
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo || !number) {
    return NextResponse.json({ error: "owner, repo, and number required" }, { status: 400 });
  }

  const body = await req.json();
  const { state, dismissed_reason, dismissed_comment } = body;

  const { data } = await octokit.rest.dependabot.updateAlert({
    owner,
    repo,
    alert_number: Number(number),
    state,
    dismissed_reason,
    dismissed_comment,
  });

  return NextResponse.json(data);
});
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/security/dependabot/
git commit -m "feat(api): add Dependabot alert list and detail routes"
```

### Task 2: Code Scanning + Secret Scanning API Routes

**Files:**
- Create: `src/app/api/github/security/code-scanning/route.ts`
- Create: `src/app/api/github/security/code-scanning/[number]/route.ts`
- Create: `src/app/api/github/security/secret-scanning/route.ts`
- Create: `src/app/api/github/security/secret-scanning/[number]/route.ts`

- [ ] **Step 1: Create code scanning list route**

Same pattern as Dependabot list but using `octokit.rest.codeScanning.listAlertsForRepo`. Filter by `state` and `severity`. Handle 404 for repos without code scanning.

- [ ] **Step 2: Create code scanning detail route**

GET uses `octokit.rest.codeScanning.getAlert`. PATCH uses `octokit.rest.codeScanning.updateAlert` with `state` and `dismissed_reason`.

- [ ] **Step 3: Create secret scanning list route**

Uses `octokit.rest.secretScanning.listAlertsForRepo`. Filter by `state` and `secret_type`. Handle 404.

- [ ] **Step 4: Create secret scanning detail route**

GET uses `octokit.rest.secretScanning.getAlert`. PATCH uses `octokit.rest.secretScanning.updateAlert` with `state` and `resolution`.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/github/security/code-scanning/ src/app/api/github/security/secret-scanning/
git commit -m "feat(api): add code scanning and secret scanning routes"
```

### Task 3: Advisory API Routes

**Files:**
- Create: `src/app/api/github/security/advisories/route.ts`
- Create: `src/app/api/github/security/advisories/[ghsa]/route.ts`

- [ ] **Step 1: Create advisory list + create route**

GET lists repository security advisories using `octokit.rest.securityAdvisories.listRepositoryAdvisories`. POST creates a draft using `octokit.rest.securityAdvisories.createRepositoryAdvisory` with `summary`, `description`, `severity`, `vulnerabilities` array.

- [ ] **Step 2: Create advisory detail + update route**

GET fetches by GHSA ID using `octokit.rest.securityAdvisories.getRepositoryAdvisory`. PATCH updates using `octokit.rest.securityAdvisories.updateRepositoryAdvisory`.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/security/advisories/
git commit -m "feat(api): add security advisory list and detail routes"
```

### Task 4: Remove Old Security Route

**Files:**
- Delete: `src/app/api/github/security/route.ts`

- [ ] **Step 1: Delete the old monolithic security route**

The existing `route.ts` fetched both Dependabot and code scanning in one call. The new split routes replace it. Check that no other code imports from it (the security overview component on the repo page fetched from it directly).

Run: `grep -r "/api/github/security" src/ --include="*.ts" --include="*.tsx" | grep -v "security/"` to find references.

Update any references to point to the new split routes.

- [ ] **Step 2: Commit**

```bash
git rm src/app/api/github/security/route.ts
git commit -m "refactor: remove old monolithic security route (replaced by split routes)"
```

### Task 5: Security + Advisory Hooks

**Files:**
- Create: `src/hooks/use-security.ts`
- Create: `src/hooks/use-advisories.ts`

- [ ] **Step 1: Create use-security.ts**

Hooks for all 3 alert types, following the same React Query pattern as `use-issues.ts`:
- `useDependabotAlerts(owner, repo, state, severity, page)` — list
- `useDependabotAlert(owner, repo, number)` — detail
- `useDismissDependabotAlert(owner, repo, number)` — PATCH mutation
- `useCodeScanningAlerts(owner, repo, state, severity, page)` — list
- `useCodeScanningAlert(owner, repo, number)` — detail
- `useDismissCodeScanningAlert(owner, repo, number)` — PATCH mutation
- `useSecretScanningAlerts(owner, repo, state, page)` — list
- `useSecretScanningAlert(owner, repo, number)` — detail
- `useResolveSecretScanningAlert(owner, repo, number)` — PATCH mutation

Each list hook takes filter params and passes as query params. Each mutation invalidates the relevant list and detail queries.

- [ ] **Step 2: Create use-advisories.ts**

- `useAdvisoryList(owner, repo)` — list
- `useAdvisoryDetail(owner, repo, ghsa)` — detail
- `useCreateAdvisory(owner, repo)` — POST mutation
- `useUpdateAdvisory(owner, repo, ghsa)` — PATCH mutation

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/hooks/use-security.ts src/hooks/use-advisories.ts
git commit -m "feat(hooks): add security alerts and advisory React Query hooks"
```

---

## Chunk 2: Shared Components

### Task 6: SeverityBadge Component

**Files:**
- Create: `src/components/security/severity-badge.tsx`

- [ ] **Step 1: Create SeverityBadge**

Reusable severity indicator. Color mapping:
- critical: `#ff1744` (bright red)
- high: `#ff5252` (red)
- medium: `#ffa726` (orange)
- low: `#66bb6a` (green)

Renders as a pill badge: colored dot + severity text. Optional CVSS score display.

Props: `severity: "critical" | "high" | "medium" | "low"`, `score?: number`, `size?: "sm" | "md"`.

- [ ] **Step 2: Commit**

```bash
git add src/components/security/severity-badge.tsx
git commit -m "feat(ui): add SeverityBadge component"
```

### Task 7: AlertFilters + AlertList Components

**Files:**
- Create: `src/components/security/alert-filters.tsx`
- Create: `src/components/security/alert-list.tsx`

- [ ] **Step 1: Create AlertFilters**

Filter bar with:
- Open/Closed toggle (same style as issues — `bg-[#00f0ff]/15` for active)
- Severity dropdown (All, Critical, High, Medium, Low)
- Additional filter slot (package for Dependabot, tool for code scanning, type for secret scanning)

Props: `state`, `onStateChange`, `severity`, `onSeverityChange`, `children` (for type-specific filters).

- [ ] **Step 2: Create AlertList**

Generic alert list component. Each row: severity dot, alert title, metadata line (number, severity badge, package/tool info, date). Click navigates to detail.

Props: `alerts` array, `type: "dependabot" | "code-scanning" | "secret-scanning"`, `owner`, `repo`, `hasMore`, `onLoadMore`, `isLoading`.

The metadata renderer is type-aware:
- Dependabot: package name, ecosystem
- Code scanning: rule description, tool name
- Secret scanning: secret type, validity

- [ ] **Step 3: Commit**

```bash
git add src/components/security/alert-filters.tsx src/components/security/alert-list.tsx
git commit -m "feat(ui): add AlertFilters and AlertList components"
```

### Task 8: AlertDetail + Type-Specific Detail Components

**Files:**
- Create: `src/components/security/alert-detail.tsx`
- Create: `src/components/security/dependabot-alert-detail.tsx`
- Create: `src/components/security/secret-scanning-alert-detail.tsx`

- [ ] **Step 1: Create AlertDetail**

Generic alert detail layout. Two-column: main content (left) + sidebar (right).

Main content: title, severity badge + CVSS, description, references.
Sidebar: status badge, action buttons (dismiss/resolve with reason dropdown), metadata (dates, identifiers).

Props: `alert` object, `type`, `onDismiss` callback, `dismissReasons` array, `children` (for type-specific content sections).

- [ ] **Step 2: Create DependabotAlertDetail**

Extends AlertDetail with Dependabot-specific info block: package name, vulnerable version range, patched version, ecosystem, manifest file path. Shows as a colored info box (red border).

- [ ] **Step 3: Create SecretScanningAlertDetail**

Extends AlertDetail with secret-specific info: secret type, validity status, locations (file paths + line numbers), resolution options (revoked, false_positive, wont_fix, used_in_tests).

- [ ] **Step 4: Commit**

```bash
git add src/components/security/alert-detail.tsx \
        src/components/security/dependabot-alert-detail.tsx \
        src/components/security/secret-scanning-alert-detail.tsx
git commit -m "feat(ui): add AlertDetail and type-specific detail components"
```

### Task 9: SecurityOverview Component

**Files:**
- Create: `src/components/security/security-overview.tsx`

- [ ] **Step 1: Create SecurityOverview**

Dashboard layout with:
- 3 summary cards (Dependabot, Code Scanning, Secret Scanning) — each shows total count, colored border based on worst severity, severity breakdown badges
- Navigation cards to Advisories, Branch Protection, CODEOWNERS (link to sub-pages)

Fetches counts from all 3 alert type APIs in parallel. Shows loading skeleton while fetching. Shows "unavailable" state for features that return 404.

Props: `owner`, `repo`.

- [ ] **Step 2: Commit**

```bash
git add src/components/security/security-overview.tsx
git commit -m "feat(ui): add SecurityOverview dashboard component"
```

### Task 10: Advisory Components

**Files:**
- Create: `src/components/security/advisory-list.tsx`
- Create: `src/components/security/advisory-detail.tsx`
- Create: `src/components/security/advisory-form.tsx`

- [ ] **Step 1: Create AdvisoryList**

List of security advisories. Each row: GHSA ID, summary, severity badge, state (published/draft), published date. Filter by state.

- [ ] **Step 2: Create AdvisoryDetail**

Full advisory view: summary, description (markdown), CVSS score, severity, affected products list, credits, references, CVE ID. Sidebar with publish/edit actions for drafts.

- [ ] **Step 3: Create AdvisoryForm**

Form for creating/editing advisories: summary input, description textarea (markdown), severity dropdown, affected products section (add/remove ecosystems + package names + version ranges). Submit creates draft or updates existing.

Props: `initial` data (for edit mode), `onSubmit`, `isPending`.

- [ ] **Step 4: Commit**

```bash
git add src/components/security/advisory-list.tsx \
        src/components/security/advisory-detail.tsx \
        src/components/security/advisory-form.tsx
git commit -m "feat(ui): add advisory list, detail, and form components"
```

---

## Chunk 3: Security Pages + Navigation

### Task 11: Security Overview + Dependabot Pages

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/security/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/dependabot/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/dependabot/[number]/page.tsx`

- [ ] **Step 1: Create security overview page**

Renders `SecurityOverview` component. Extracts `owner` and `repo` from route params.

- [ ] **Step 2: Create Dependabot list page**

Uses `useDependabotAlerts` hook with state/severity filters. Renders `AlertFilters` + `AlertList` with type="dependabot". Add ecosystem dropdown as extra filter.

- [ ] **Step 3: Create Dependabot detail page**

Uses `useDependabotAlert` hook. Renders `DependabotAlertDetail`. Wires dismiss callback to `useDismissDependabotAlert` mutation.

- [ ] **Step 4: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/security/
git commit -m "feat(pages): add security overview and Dependabot pages"
```

### Task 12: Code Scanning + Secret Scanning Pages

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/security/code-scanning/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/code-scanning/[number]/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/secret-scanning/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/secret-scanning/[number]/page.tsx`

- [ ] **Step 1: Create code scanning pages**

Same pattern as Dependabot: list page with `useCodeScanningAlerts` + `AlertList` type="code-scanning", detail page with `useCodeScanningAlert` + `AlertDetail`.

- [ ] **Step 2: Create secret scanning pages**

Same pattern: list with `useSecretScanningAlerts` + `AlertList` type="secret-scanning", detail with `useSecretScanningAlert` + `SecretScanningAlertDetail`.

- [ ] **Step 3: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/security/code-scanning/ \
        src/app/(viewer)/[owner]/[repo]/security/secret-scanning/
git commit -m "feat(pages): add code scanning and secret scanning pages"
```

### Task 13: Advisory Pages

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/security/advisories/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/advisories/new/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/security/advisories/[ghsa]/page.tsx`

- [ ] **Step 1: Create advisory list page**

Uses `useAdvisoryList`. Renders `AdvisoryList`.

- [ ] **Step 2: Create new advisory page**

Renders `AdvisoryForm` in create mode. On submit, calls `useCreateAdvisory`. Navigates to detail on success.

- [ ] **Step 3: Create advisory detail page**

Uses `useAdvisoryDetail`. Renders `AdvisoryDetail`. For draft advisories, shows `AdvisoryForm` inline for editing (per spec).

- [ ] **Step 4: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/security/advisories/
git commit -m "feat(pages): add advisory list, create, and detail pages"
```

### Task 14: Add Security Tab to Repo Layout

**Files:**
- Modify: `src/app/(viewer)/[owner]/[repo]/layout.tsx`

- [ ] **Step 1: Add Security and Settings tabs**

Add to the `tabs` array in the repo layout:

```typescript
{
  href: `/${owner}/${repo}/security`,
  label: "Security",
  icon: <Shield className="w-4 h-4" />,
  match: "security",
},
{
  href: `/${owner}/${repo}/settings`,
  label: "Settings",
  icon: <Settings className="w-4 h-4" />,
  match: "settings",
},
```

Import `Shield` and `Settings` from lucide-react.

- [ ] **Step 2: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/app/(viewer)/[owner]/[repo]/layout.tsx
git commit -m "feat(nav): add Security and Settings tabs to repo layout"
```

### Task 15: Final verification

- [ ] **Step 1: TypeScript check**

Run: `npx tsc --noEmit`

- [ ] **Step 2: Smoke test**

Run: `npm run dev`
- Navigate to a repo with Dependabot alerts → Security tab shows overview
- Click into Dependabot → alert list with filters
- Click an alert → detail page with dismiss action
- Check code scanning and secret scanning tabs
- Advisory section visible

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: Phase 4C security polish and fixes"
```
