# Phase 4B: Social Features + Gists — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Full gist CRUD with Monaco editor and discovery (your gists, starred, public), plus starring repos from user profiles.

**Architecture:** Gist API routes proxy GitHub's Gist REST API. GistEditor reuses the Monaco editor from Phase 3 code editing. Dashboard layout hosts gist pages. Gist detail renders files with syntax highlighting.

**Tech Stack:** Next.js App Router, React Query, Octokit REST, Monaco Editor (existing), Lucide icons

**Spec:** `docs/superpowers/specs/2026-03-21-phase4-complete-coverage-design.md`

---

## File Structure

### API Routes (4 files)
- `src/app/api/github/gists/route.ts` — GET list / POST create
- `src/app/api/github/gists/[id]/route.ts` — GET detail / PATCH update / DELETE
- `src/app/api/github/gists/[id]/star/route.ts` — PUT star / DELETE unstar
- `src/app/api/github/gists/[id]/forks/route.ts` — GET list forks / POST fork

### Hooks (1 file)
- `src/hooks/use-gists.ts` — useGistList, useGistDetail, useCreateGist, useUpdateGist, useDeleteGist, useStarGist, useUnstarGist, useForkGist, useGistForks

### Components (5 files)
- `src/components/gists/gist-list.tsx` — Tabbed list with code previews
- `src/components/gists/gist-card.tsx` — Individual gist preview card
- `src/components/gists/gist-editor.tsx` — Multi-file editor with Monaco
- `src/components/gists/gist-detail.tsx` — Full gist view with files rendered
- `src/components/gists/gist-fork-list.tsx` — Fork list

### Pages (4 files)
- `src/app/(dashboard)/gists/page.tsx` — Gist list page
- `src/app/(dashboard)/gists/new/page.tsx` — Create gist page
- `src/app/(dashboard)/gists/[id]/page.tsx` — Gist detail page
- `src/app/(dashboard)/gists/[id]/edit/page.tsx` — Edit gist page

---

## Chunk 1: Gist API Routes + Hooks

### Task 1: Gist List + Create API Route

**Files:**
- Create: `src/app/api/github/gists/route.ts`

- [ ] **Step 1: Create gist list/create route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "20");
  const tab = req.nextUrl.searchParams.get("tab") || "mine"; // mine | starred | public

  let data;
  if (tab === "starred") {
    const res = await octokit.rest.gists.listStarred({ page, per_page });
    data = res.data;
  } else if (tab === "public") {
    const res = await octokit.rest.gists.listPublic({ page, per_page });
    data = res.data;
  } else {
    const res = await octokit.rest.gists.list({ page, per_page });
    data = res.data;
  }

  return NextResponse.json({
    gists: data,
    hasMore: data.length >= per_page,
  });
});

export const POST = withGitHubSession(async (req, octokit) => {
  const body = await req.json();
  const { description, files, isPublic } = body;

  if (!files || Object.keys(files).length === 0) {
    return NextResponse.json({ error: "At least one file required" }, { status: 400 });
  }

  const { data } = await octokit.rest.gists.create({
    description: description || "",
    public: isPublic ?? false,
    files,
  });

  return NextResponse.json(data);
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/gists/route.ts
git commit -m "feat(api): add gist list and create routes"
```

### Task 2: Gist Detail / Update / Delete Route

**Files:**
- Create: `src/app/api/github/gists/[id]/route.ts`

- [ ] **Step 1: Create gist CRUD route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const { data } = await octokit.rest.gists.get({ gist_id: id });
  return NextResponse.json(data);
});

export const PATCH = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const body = await req.json();
  const { description, files } = body;

  const { data } = await octokit.rest.gists.update({
    gist_id: id,
    description,
    files,
  });

  return NextResponse.json(data);
});

export const DELETE = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  await octokit.rest.gists.delete({ gist_id: id });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/gists/[id]/route.ts
git commit -m "feat(api): add gist detail, update, delete routes"
```

### Task 3: Gist Star + Fork Routes

**Files:**
- Create: `src/app/api/github/gists/[id]/star/route.ts`
- Create: `src/app/api/github/gists/[id]/forks/route.ts`

- [ ] **Step 1: Create star route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  await octokit.rest.gists.star({ gist_id: id });
  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  await octokit.rest.gists.unstar({ gist_id: id });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 2: Create forks route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const { data } = await octokit.rest.gists.listForks({ gist_id: id, page, per_page: 30 });

  return NextResponse.json({
    forks: data,
    hasMore: data.length >= 30,
  });
});

export const POST = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const { data } = await octokit.rest.gists.fork({ gist_id: id });
  return NextResponse.json(data);
});
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/gists/[id]/star/route.ts \
        src/app/api/github/gists/[id]/forks/route.ts
git commit -m "feat(api): add gist star and fork routes"
```

### Task 4: React Query Hooks — use-gists.ts

**Files:**
- Create: `src/hooks/use-gists.ts`

- [ ] **Step 1: Create gist hooks**

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useGistList(tab = "mine", page = 1) {
  return useQuery({
    queryKey: ["gists", tab, page],
    queryFn: async () => {
      const params = new URLSearchParams({ tab, page: String(page), per_page: "20" });
      const res = await fetch(`/api/github/gists?${params}`);
      if (!res.ok) throw new Error("Failed to fetch gists");
      return res.json();
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function useGistDetail(id: string) {
  return useQuery({
    queryKey: ["gist", id],
    queryFn: async () => {
      const res = await fetch(`/api/github/gists/${id}`);
      if (!res.ok) throw new Error("Failed to fetch gist");
      return res.json();
    },
    staleTime: 60 * 1000,
    enabled: !!id,
  });
}

export function useCreateGist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { description: string; files: Record<string, { content: string }>; isPublic: boolean }) => {
      const res = await fetch("/api/github/gists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to create gist");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useUpdateGist(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { description?: string; files?: Record<string, { content: string } | null> }) => {
      const res = await fetch(`/api/github/gists/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to update gist");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gist", id] });
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useDeleteGist(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/gists/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete gist");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useStarGist(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/gists/${id}/star`, { method: "PUT" });
      if (!res.ok) throw new Error("Failed to star gist");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gist", id] });
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useUnstarGist(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/gists/${id}/star`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to unstar gist");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gist", id] });
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useForkGist(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/gists/${id}/forks`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to fork gist");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gists"] });
    },
  });
}

export function useGistForks(id: string, page = 1) {
  return useQuery({
    queryKey: ["gist-forks", id, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page) });
      const res = await fetch(`/api/github/gists/${id}/forks?${params}`);
      if (!res.ok) throw new Error("Failed to fetch gist forks");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!id,
  });
}
```

- [ ] **Step 2: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/hooks/use-gists.ts
git commit -m "feat(hooks): add gist React Query hooks"
```

---

## Chunk 2: Gist Components + Pages

### Task 5: GistCard Component

**Files:**
- Create: `src/components/gists/gist-card.tsx`

- [ ] **Step 1: Create GistCard**

Individual gist preview card. Shows: first filename as title (cyan link), description, code preview (first 4 lines of first file, monospace, dark background), visibility badge (Public green / Secret orange), star count, fork count, file count, last updated time.

Props: `gist` object from API, `onClick` callback.

Use the cyberpunk theme. Code preview uses `bg-[#0a0a14]` with `font-mono text-xs text-[#aaa]`.

- [ ] **Step 2: Commit**

```bash
git add src/components/gists/gist-card.tsx
git commit -m "feat(ui): add GistCard component"
```

### Task 6: GistList Component

**Files:**
- Create: `src/components/gists/gist-list.tsx`

- [ ] **Step 1: Create GistList**

Tabbed container: Your Gists | Starred | All Public. Each tab renders a list of `GistCard` components. Uses `useGistList` hook with tab parameter. "+ New Gist" button in header links to `/gists/new`.

Loading state with spinner. Empty state with appropriate message per tab.

Props: none (manages its own state via hooks).

- [ ] **Step 2: Commit**

```bash
git add src/components/gists/gist-list.tsx
git commit -m "feat(ui): add GistList tabbed component"
```

### Task 7: GistEditor Component

**Files:**
- Create: `src/components/gists/gist-editor.tsx`

- [ ] **Step 1: Create GistEditor**

Multi-file gist editor. Structure:
- Description input field at top
- For each file: filename input + Monaco editor instance + remove button
- "+ Add file" button (dashed border)
- Footer: public/secret dropdown + Create/Save button

Reuse the Monaco editor pattern from `src/components/editor/code-editor.tsx`. Each file section has a header with filename input and a Monaco editor below (height: 200px, auto-resize).

Props: `initialDescription`, `initialFiles` (for edit mode), `onSubmit` callback, `isEditing` boolean, `isPending` boolean.

The `files` state is `Array<{ filename: string; content: string }>`. On submit, convert to GitHub's format: `Record<string, { content: string }>`.

- [ ] **Step 2: Commit**

```bash
git add src/components/gists/gist-editor.tsx
git commit -m "feat(ui): add GistEditor with Monaco integration"
```

### Task 8: GistDetail + GistForkList Components

**Files:**
- Create: `src/components/gists/gist-detail.tsx`
- Create: `src/components/gists/gist-fork-list.tsx`

- [ ] **Step 1: Create GistDetail**

Full gist view. Header: description, owner avatar + name, created/updated dates, star/fork/edit/delete action buttons. Then for each file: file header (filename, size, raw link) + code block with syntax highlighting (use Monaco in read-only mode or pre-formatted code).

Props: `gist` object, `onStar`/`onUnstar`/`onFork`/`onDelete` callbacks, `isOwner` boolean.

- [ ] **Step 2: Create GistForkList**

Simple list of gist forks. Each row: owner avatar + name, created date, link to their fork. Paginated.

Props: `forks` array, `hasMore`, `onLoadMore`.

- [ ] **Step 3: Commit**

```bash
git add src/components/gists/gist-detail.tsx src/components/gists/gist-fork-list.tsx
git commit -m "feat(ui): add GistDetail and GistForkList components"
```

### Task 9: Gist Pages

**Files:**
- Create: `src/app/(dashboard)/gists/page.tsx`
- Create: `src/app/(dashboard)/gists/new/page.tsx`
- Create: `src/app/(dashboard)/gists/[id]/page.tsx`
- Create: `src/app/(dashboard)/gists/[id]/edit/page.tsx`

- [ ] **Step 1: Create gist list page**

Simple wrapper that renders `GistList` component. Page title "Gists".

- [ ] **Step 2: Create new gist page**

Renders `GistEditor` in create mode. On submit, calls `useCreateGist` mutation, then navigates to the new gist's detail page on success using `router.push`.

- [ ] **Step 3: Create gist detail page**

Uses `useGistDetail(id)`. Renders `GistDetail`. Fetches whether current user owns it (compare `gist.owner.login` with session user). Shows `GistForkList` below if gist has forks.

- [ ] **Step 4: Create gist edit page**

Uses `useGistDetail(id)` to load current data. Renders `GistEditor` in edit mode with initial values. On submit, calls `useUpdateGist` mutation.

- [ ] **Step 5: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/app/(dashboard)/gists/
git commit -m "feat(pages): add gist list, create, detail, edit pages"
```

### Task 10: Update Sidebar with Gists Entry

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Add Gists to sidebar**

If not already added in Phase 4A, add `{ href: "/gists", label: "Gists", icon: FileCode }` to the `navItemsBefore` array after Collections. Import `FileCode` from lucide-react.

- [ ] **Step 2: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(nav): add Gists entry to sidebar"
```

### Task 11: Final verification

- [ ] **Step 1: TypeScript check**

Run: `npx tsc --noEmit`

- [ ] **Step 2: Smoke test**

Run: `npm run dev`
- Navigate to `/gists` — list page loads with tabs
- Click "+ New Gist" — editor loads with Monaco
- Create a gist — redirects to detail
- Click edit — loads editor with existing content
- Star/unstar/fork — buttons work

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: Phase 4B gists polish and fixes"
```
