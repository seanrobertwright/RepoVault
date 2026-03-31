# Phase 4D: Protection, Account, Notifications — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch protection rules and rulesets CRUD, CODEOWNERS viewer, SSH/GPG key management, email management, and rebuilt notification inbox with triage features.

**Architecture:** Branch protection and rulesets live under repo settings routes. Account management (keys, emails) uses authenticated user API routes. Notification inbox is rebuilt from scratch with localStorage-based archive, repo grouping, and mute support.

**Tech Stack:** Next.js App Router, React Query, Octokit REST, Monaco Editor (for CODEOWNERS), Lucide icons

**Spec:** `docs/superpowers/specs/2026-03-21-phase4-complete-coverage-design.md`

---

## File Structure

### API Routes (5 files)
- `src/app/api/github/repos/branch-protection/route.ts` — GET/PUT/DELETE branch protection
- `src/app/api/github/repos/rulesets/route.ts` — GET list / POST create
- `src/app/api/github/repos/rulesets/[id]/route.ts` — GET/PATCH/DELETE ruleset
- `src/app/api/github/user/keys/route.ts` — GET/POST/DELETE SSH keys
- `src/app/api/github/user/gpg-keys/route.ts` — GET/POST/DELETE GPG keys
- `src/app/api/github/user/emails/route.ts` — GET/POST/DELETE emails

### Notification API Routes (modifications to existing, 2 files)
- `src/app/api/github/notifications/route.ts` — Enhanced with state/repo/type filters
- `src/app/api/github/notifications/[threadId]/mute/route.ts` — PUT/DELETE mute

### Hooks (3 files)
- `src/hooks/use-branch-protection.ts` — protection rules + rulesets CRUD
- `src/hooks/use-account.ts` — SSH keys, GPG keys, emails
- `src/hooks/use-notifications.ts` — Rebuilt (enhanced existing)

### Components (13 files)
- `src/components/security/branch-rule-list.tsx` — Branch protection rule list
- `src/components/security/branch-rule-form.tsx` — Branch rule editor
- `src/components/security/ruleset-list.tsx` — Rulesets list
- `src/components/security/ruleset-form.tsx` — Ruleset editor
- `src/components/security/codeowners-viewer.tsx` — CODEOWNERS display
- `src/components/account/ssh-key-list.tsx` — SSH key list
- `src/components/account/gpg-key-list.tsx` — GPG key list
- `src/components/account/key-upload-form.tsx` — Key upload form
- `src/components/account/email-list.tsx` — Email list
- `src/components/notifications/notification-inbox.tsx` — Rebuilt inbox
- `src/components/notifications/notification-group.tsx` — Repo-grouped notifications
- `src/components/notifications/notification-filters.tsx` — Filter bar

### Pages (7 files)
- `src/app/(viewer)/[owner]/[repo]/settings/branches/page.tsx` — Branch protection
- `src/app/(viewer)/[owner]/[repo]/settings/rules/page.tsx` — Rulesets list
- `src/app/(viewer)/[owner]/[repo]/settings/rules/new/page.tsx` — Create ruleset
- `src/app/(viewer)/[owner]/[repo]/settings/rules/[id]/page.tsx` — Edit ruleset
- `src/app/(viewer)/[owner]/[repo]/codeowners/page.tsx` — CODEOWNERS viewer
- `src/app/(dashboard)/settings/keys/page.tsx` — SSH + GPG keys
- `src/app/(dashboard)/settings/emails/page.tsx` — Emails

### Modified Pages (1 file)
- `src/app/(dashboard)/notifications/page.tsx` — Rebuilt notification inbox

---

## Chunk 1: Branch Protection + Rulesets

### Task 1: Branch Protection API Route

**Files:**
- Create: `src/app/api/github/repos/branch-protection/route.ts`

- [ ] **Step 1: Create branch protection route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const branch = req.nextUrl.searchParams.get("branch");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  if (branch) {
    // Get protection for specific branch
    try {
      const { data } = await octokit.rest.repos.getBranchProtection({
        owner, repo, branch,
      });
      return NextResponse.json(data);
    } catch (error: any) {
      if (error.status === 404) {
        return NextResponse.json({ protected: false });
      }
      if (error.status === 403) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      throw error;
    }
  }

  // List all protected branches
  const { data: branches } = await octokit.rest.repos.listBranches({
    owner, repo, protected: true, per_page: 100,
  });

  // Fetch protection details for each
  const protections = await Promise.all(
    branches.map(async (b) => {
      try {
        const { data } = await octokit.rest.repos.getBranchProtection({
          owner, repo, branch: b.name,
        });
        return { branch: b.name, ...data };
      } catch {
        return { branch: b.name, error: true };
      }
    })
  );

  return NextResponse.json({ protections });
});

export const PUT = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const branch = req.nextUrl.searchParams.get("branch");
  if (!owner || !repo || !branch) {
    return NextResponse.json({ error: "owner, repo, and branch required" }, { status: 400 });
  }

  const body = await req.json();
  const { data } = await octokit.rest.repos.updateBranchProtection({
    owner, repo, branch,
    ...body,
  });

  return NextResponse.json(data);
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const branch = req.nextUrl.searchParams.get("branch");
  if (!owner || !repo || !branch) {
    return NextResponse.json({ error: "owner, repo, and branch required" }, { status: 400 });
  }

  await octokit.rest.repos.deleteBranchProtection({ owner, repo, branch });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/repos/branch-protection/route.ts
git commit -m "feat(api): add branch protection CRUD route"
```

### Task 2: Rulesets API Routes

**Files:**
- Create: `src/app/api/github/repos/rulesets/route.ts`
- Create: `src/app/api/github/repos/rulesets/[id]/route.ts`

- [ ] **Step 1: Create rulesets list + create route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.repos.getRepoRulesets({
    owner, repo, per_page: 100,
  });

  return NextResponse.json({ rulesets: data });
});

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const body = await req.json();
  const { data } = await octokit.rest.repos.createRepoRuleset({
    owner, repo, ...body,
  });

  return NextResponse.json(data);
});
```

- [ ] **Step 2: Create ruleset detail + update + delete route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo || !id) {
    return NextResponse.json({ error: "owner, repo, and id required" }, { status: 400 });
  }

  const { data } = await octokit.rest.repos.getRepoRuleset({
    owner, repo, ruleset_id: Number(id),
  });

  return NextResponse.json(data);
});

export const PATCH = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo || !id) {
    return NextResponse.json({ error: "owner, repo, and id required" }, { status: 400 });
  }

  const body = await req.json();
  const { data } = await octokit.rest.repos.updateRepoRuleset({
    owner, repo, ruleset_id: Number(id), ...body,
  });

  return NextResponse.json(data);
});

export const DELETE = withGitHubSession(async (req, octokit, { params }) => {
  const { id } = await params;
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo || !id) {
    return NextResponse.json({ error: "owner, repo, and id required" }, { status: 400 });
  }

  await octokit.rest.repos.deleteRepoRuleset({
    owner, repo, ruleset_id: Number(id),
  });

  return NextResponse.json({ success: true });
});
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/repos/rulesets/
git commit -m "feat(api): add rulesets CRUD routes"
```

### Task 3: Branch Protection + Rulesets Hooks

**Files:**
- Create: `src/hooks/use-branch-protection.ts`

- [ ] **Step 1: Create hooks**

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useBranchProtections(owner: string, repo: string) {
  return useQuery({
    queryKey: ["branch-protections", owner, repo],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/branch-protection?${params}`);
      if (!res.ok) throw new Error("Failed to fetch branch protections");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useBranchProtection(owner: string, repo: string, branch: string) {
  return useQuery({
    queryKey: ["branch-protection", owner, repo, branch],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo, branch });
      const res = await fetch(`/api/github/repos/branch-protection?${params}`);
      if (!res.ok) throw new Error("Failed to fetch branch protection");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!branch,
  });
}

export function useUpdateBranchProtection(owner: string, repo: string, branch: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const params = new URLSearchParams({ owner, repo, branch });
      const res = await fetch(`/api/github/repos/branch-protection?${params}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to update branch protection");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branch-protections", owner, repo] });
      queryClient.invalidateQueries({ queryKey: ["branch-protection", owner, repo, branch] });
    },
  });
}

export function useDeleteBranchProtection(owner: string, repo: string, branch: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams({ owner, repo, branch });
      const res = await fetch(`/api/github/repos/branch-protection?${params}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete branch protection");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branch-protections", owner, repo] });
    },
  });
}

export function useRulesets(owner: string, repo: string) {
  return useQuery({
    queryKey: ["rulesets", owner, repo],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/rulesets?${params}`);
      if (!res.ok) throw new Error("Failed to fetch rulesets");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useRuleset(owner: string, repo: string, id: number) {
  return useQuery({
    queryKey: ["ruleset", owner, repo, id],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/rulesets/${id}?${params}`);
      if (!res.ok) throw new Error("Failed to fetch ruleset");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!id,
  });
}

export function useCreateRuleset(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/rulesets?${params}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to create ruleset");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rulesets", owner, repo] });
    },
  });
}

export function useUpdateRuleset(owner: string, repo: string, id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/rulesets/${id}?${params}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to update ruleset");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rulesets", owner, repo] });
      queryClient.invalidateQueries({ queryKey: ["ruleset", owner, repo, id] });
    },
  });
}

export function useDeleteRuleset(owner: string, repo: string, id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams({ owner, repo });
      const res = await fetch(`/api/github/repos/rulesets/${id}?${params}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete ruleset");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rulesets", owner, repo] });
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-branch-protection.ts
git commit -m "feat(hooks): add branch protection and rulesets hooks"
```

### Task 4: Branch Protection Components

**Files:**
- Create: `src/components/security/branch-rule-list.tsx`
- Create: `src/components/security/branch-rule-form.tsx`
- Create: `src/components/security/ruleset-list.tsx`
- Create: `src/components/security/ruleset-form.tsx`

- [ ] **Step 1: Create BranchRuleList**

List of branch protection rules. Each row shows: branch pattern (monospace, cyan), enabled protection badges (green pills: "Require PR reviews (N)", "Require status checks", "No force push", "No deletions", "Require signed commits"), Edit and Delete buttons.

"+ Add rule" button at top. Uses `useBranchProtections` hook.

- [ ] **Step 2: Create BranchRuleForm**

Full branch protection editor. Sections:
- Branch name pattern input (text, monospace)
- Require pull request reviews: toggle + required approving reviewers count (1-6)
- Require status checks: toggle + status check name inputs (add/remove)
- Require signed commits: toggle
- Require linear history: toggle
- Include administrators: toggle
- Allow force pushes: toggle
- Allow deletions: toggle

Each toggle is a checkbox with label. Submit calls `useUpdateBranchProtection`.

Props: `initialData` (for edit), `onSubmit`, `isPending`, `branch` (for edit mode).

- [ ] **Step 3: Create RulesetList**

List of rulesets. Each row: name, enforcement status (active/disabled/evaluate), target branches count, rule count. Edit and Delete buttons. "+ Add ruleset" button.

- [ ] **Step 4: Create RulesetForm**

Ruleset editor. Sections:
- Name input
- Enforcement dropdown (active, disabled, evaluate)
- Target branches (include/exclude patterns, add/remove)
- Bypass actors (teams/apps, add/remove)
- Rules section: toggles for each rule type (creation, update, deletion, required_linear_history, required_signatures, pull_request with settings, required_status_checks with list)

This is the most complex form in Phase 4. Keep sections collapsible for manageability.

- [ ] **Step 5: Commit**

```bash
git add src/components/security/branch-rule-list.tsx \
        src/components/security/branch-rule-form.tsx \
        src/components/security/ruleset-list.tsx \
        src/components/security/ruleset-form.tsx
git commit -m "feat(ui): add branch protection and ruleset components"
```

### Task 5: Branch Protection + Rulesets Pages

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/settings/branches/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/settings/rules/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/settings/rules/new/page.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/settings/rules/[id]/page.tsx`

- [ ] **Step 1: Create branch protection page**

Renders `BranchRuleList`. Click "Add rule" shows `BranchRuleForm` inline. Click "Edit" on existing rule shows form pre-populated.

- [ ] **Step 2: Create rulesets list page**

Renders `RulesetList`.

- [ ] **Step 3: Create new ruleset page**

Renders `RulesetForm` in create mode. On submit redirects to rulesets list.

- [ ] **Step 4: Create edit ruleset page**

Uses `useRuleset` to load data. Renders `RulesetForm` with initial data.

- [ ] **Step 5: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/settings/
git commit -m "feat(pages): add branch protection and rulesets pages"
```

### Task 6: CODEOWNERS Viewer

**Files:**
- Create: `src/components/security/codeowners-viewer.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/codeowners/page.tsx`

- [ ] **Step 1: Create CodeownersViewer component**

Fetches CODEOWNERS file content from existing `/api/github/repos/contents` route (path=CODEOWNERS or .github/CODEOWNERS or docs/CODEOWNERS). Parses the file into rules. Each rule row shows: file pattern (monospace), assigned owners (user/team links). Comments shown in gray. Invalid patterns highlighted.

- [ ] **Step 2: Create CODEOWNERS page**

Renders `CodeownersViewer`. Shows "No CODEOWNERS file found" if file doesn't exist in any standard location.

- [ ] **Step 3: Commit**

```bash
git add src/components/security/codeowners-viewer.tsx \
        src/app/(viewer)/[owner]/[repo]/codeowners/page.tsx
git commit -m "feat: add CODEOWNERS viewer page"
```

---

## Chunk 2: Account Management

### Task 7: Account API Routes

**Files:**
- Create: `src/app/api/github/user/keys/route.ts`
- Create: `src/app/api/github/user/gpg-keys/route.ts`
- Create: `src/app/api/github/user/emails/route.ts`

- [ ] **Step 1: Create SSH keys route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const { data } = await octokit.rest.users.listPublicSshKeysForAuthenticatedUser({ per_page: 100 });
  return NextResponse.json(data);
});

export const POST = withGitHubSession(async (req, octokit) => {
  const { title, key } = await req.json();
  if (!title || !key) {
    return NextResponse.json({ error: "title and key required" }, { status: 400 });
  }
  const { data } = await octokit.rest.users.createPublicSshKeyForAuthenticatedUser({ title, key });
  return NextResponse.json(data);
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const keyId = req.nextUrl.searchParams.get("id");
  if (!keyId) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  await octokit.rest.users.deletePublicSshKeyForAuthenticatedUser({ key_id: Number(keyId) });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 2: Create GPG keys route**

Same pattern using `octokit.rest.users.listGpgKeysForAuthenticatedUser`, `createGpgKeyForAuthenticatedUser`, `deleteGpgKeyForAuthenticatedUser`. POST body has `armored_public_key` field.

- [ ] **Step 3: Create emails route**

GET: `octokit.rest.users.listEmailsForAuthenticatedUser`
POST: `octokit.rest.users.addEmailForAuthenticatedUser` with `emails` array
DELETE: `octokit.rest.users.deleteEmailForAuthenticatedUser` with `emails` array

- [ ] **Step 4: Commit**

```bash
git add src/app/api/github/user/
git commit -m "feat(api): add SSH keys, GPG keys, and emails routes"
```

### Task 8: Account Hooks

**Files:**
- Create: `src/hooks/use-account.ts`

- [ ] **Step 1: Create account hooks**

Standard React Query hooks for SSH keys, GPG keys, and emails. Each with list query + create/delete mutations that invalidate the list.

- `useSSHKeys()` — list
- `useAddSSHKey()` — POST mutation
- `useDeleteSSHKey()` — DELETE mutation
- `useGPGKeys()` — list
- `useAddGPGKey()` — POST mutation
- `useDeleteGPGKey()` — DELETE mutation
- `useEmails()` — list
- `useAddEmail()` — POST mutation
- `useDeleteEmail()` — DELETE mutation

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-account.ts
git commit -m "feat(hooks): add account management hooks"
```

### Task 9: Account Components

**Files:**
- Create: `src/components/account/ssh-key-list.tsx`
- Create: `src/components/account/gpg-key-list.tsx`
- Create: `src/components/account/key-upload-form.tsx`
- Create: `src/components/account/email-list.tsx`

- [ ] **Step 1: Create SSHKeyList**

List of SSH keys. Each row: title, fingerprint (truncated, monospace), created date, delete button (red). Uses `useSSHKeys` hook.

- [ ] **Step 2: Create GPGKeyList**

List of GPG keys. Each row: key ID (monospace), associated emails, created date, expiry date (warning if expired), delete button.

- [ ] **Step 3: Create KeyUploadForm**

Shared form for adding SSH or GPG keys. Title input + key content textarea (monospace, tall). "Add key" button. Type prop determines which mutation to call.

Props: `type: "ssh" | "gpg"`, `onSuccess` callback.

- [ ] **Step 4: Create EmailList**

List of emails. Each row: email address, primary badge (cyan), verified badge (green) or unverified badge (orange), delete button (not for primary). "Add email" input + button at bottom.

- [ ] **Step 5: Commit**

```bash
git add src/components/account/
git commit -m "feat(ui): add account management components"
```

### Task 10: Account Settings Pages

**Files:**
- Create: `src/app/(dashboard)/settings/keys/page.tsx`
- Create: `src/app/(dashboard)/settings/emails/page.tsx`

- [ ] **Step 1: Create keys page**

Two sections: SSH Keys (renders `SSHKeyList` + `KeyUploadForm` type="ssh") and GPG Keys (renders `GPGKeyList` + `KeyUploadForm` type="gpg").

- [ ] **Step 2: Create emails page**

Renders `EmailList`. Page title "Email Settings".

- [ ] **Step 3: Add sidebar entries for Keys and Emails**

Add to Settings section in sidebar (if not already a sub-nav pattern, add `{ href: "/settings/keys", label: "SSH & GPG Keys", icon: Key }` and `{ href: "/settings/emails", label: "Emails", icon: Mail }`). May need to adjust the existing Settings nav to be expandable or add sub-links.

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/settings/keys/page.tsx \
        src/app/(dashboard)/settings/emails/page.tsx \
        src/components/layout/sidebar.tsx
git commit -m "feat(pages): add SSH/GPG keys and email settings pages"
```

---

## Chunk 3: Rebuilt Notification Inbox

### Task 11: Enhance Notification API Route

**Files:**
- Modify: `src/app/api/github/notifications/route.ts`
- Create: `src/app/api/github/notifications/[threadId]/mute/route.ts`

- [ ] **Step 1: Enhance GET notifications route**

Update the existing route to support additional filter params:
- `state` — not used directly by GitHub API, but filter results (all notifications are fetched, then filtered client-side for "archived" via localStorage)
- `repo` — filter by `repository.full_name`
- `type` — filter by `subject.type` (PullRequest, Issue, Discussion, etc.)

Read the existing route first, then add the filtering logic.

- [ ] **Step 2: Create mute route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit, { params }) => {
  const { threadId } = await params;
  if (!threadId) {
    return NextResponse.json({ error: "threadId required" }, { status: 400 });
  }

  // Set subscription to "ignore" to mute
  await octokit.rest.activity.setThreadSubscription({
    thread_id: Number(threadId),
    ignored: true,
  });

  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit, { params }) => {
  const { threadId } = await params;
  if (!threadId) {
    return NextResponse.json({ error: "threadId required" }, { status: 400 });
  }

  // Remove subscription to unmute
  await octokit.rest.activity.deleteThreadSubscription({
    thread_id: Number(threadId),
  });

  return NextResponse.json({ success: true });
});
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/notifications/route.ts \
        src/app/api/github/notifications/[threadId]/mute/route.ts
git commit -m "feat(api): enhance notifications with filters and mute support"
```

### Task 12: Rebuild Notification Hooks

**Files:**
- Modify: `src/hooks/use-notifications.ts`

- [ ] **Step 1: Read existing hooks**

Read `src/hooks/use-notifications.ts` to understand current structure.

- [ ] **Step 2: Enhance existing hooks**

Keep `useUnreadCount` unchanged (NotificationBell depends on it). Update `useNotifications` to accept new filter params. Add new hooks:

- `useMuteNotification()` — PUT mutation for muting
- `useUnmuteNotification()` — DELETE mutation for unmuting

Also add a localStorage-based archive system:
- `useArchivedIds()` — reads/writes archived thread IDs from localStorage
- Archive/unarchive just adds/removes IDs from the localStorage set

- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-notifications.ts
git commit -m "feat(hooks): enhance notification hooks with mute and archive support"
```

### Task 13: Notification Inbox Components

**Files:**
- Create: `src/components/notifications/notification-filters.tsx`
- Create: `src/components/notifications/notification-group.tsx`
- Modify: `src/components/notifications/notification-inbox.tsx` (or create if doesn't exist)

- [ ] **Step 1: Create NotificationFilters**

Filter bar with:
- Unread / Read / Archived tab toggle
- Repo dropdown (populated from unique repos in notification list)
- Type dropdown (All, Pull Request, Issue, Discussion, etc.)
- "Mark all read" button (right-aligned)

Props: `state`, `onStateChange`, `repo`, `onRepoChange`, `type`, `onTypeChange`, `onMarkAllRead`.

- [ ] **Step 2: Create NotificationGroup**

Groups notifications by repository. Header shows repo full_name (cyan link) + notification count. Children are `NotificationItem` components.

Each `NotificationItem` gets action buttons: checkmark (mark read), mute icon, archive icon.

Props: `repoFullName`, `notifications` array, `onMarkRead`, `onMute`, `onArchive`.

- [ ] **Step 3: Commit**

```bash
git add src/components/notifications/notification-filters.tsx \
        src/components/notifications/notification-group.tsx
git commit -m "feat(ui): add notification filters and grouping components"
```

### Task 14: Rebuild Notification Inbox Page

**Files:**
- Modify: `src/app/(dashboard)/notifications/page.tsx`

- [ ] **Step 1: Read existing page**

Read the current notifications page to understand what exists.

- [ ] **Step 2: Rebuild the page**

Replace the existing implementation with the new design:
- Use `NotificationFilters` at top
- Group notifications by repo using `NotificationGroup`
- Filter by state (unread/read/archived — archived uses localStorage)
- Filter by repo and type
- Per-item actions: mark read, mute, archive
- Loading and empty states

Keep the existing `NotificationItem` component from `src/components/notifications/notification-item.tsx` if it's compatible, or enhance it with the new action buttons (mute, archive).

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/app/(dashboard)/notifications/page.tsx
git commit -m "feat(pages): rebuild notification inbox with triage features"
```

### Task 15: Final verification

- [ ] **Step 1: TypeScript check**

Run: `npx tsc --noEmit`

- [ ] **Step 2: Smoke test**

Run: `npm run dev`
- Navigate to repo settings → branch protection rules visible
- Create/edit/delete branch rules
- Rulesets page works
- CODEOWNERS viewer shows parsed file
- Settings > Keys page shows SSH/GPG keys
- Settings > Emails shows email list
- Notifications page has new filters, repo grouping, mute/archive buttons
- NotificationBell dropdown still works independently

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: Phase 4D polish and fixes"
```
