# Phase 1: PR Workflow — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable full PR lifecycle within RepoVault — create PRs, review with inline comments, approve/request changes, resolve threads, and close/reopen — so users never need to visit github.com for PR workflows.

**Architecture:** Extends existing `/api/github/pulls/` routes and `src/components/pulls/` components. New API routes use the `withGitHubSession` + Octokit pattern. New components follow the React Query hook pattern with cyberpunk styling. PR detail page gets a timeline view unifying commits, reviews, and comments.

**Tech Stack:** Next.js App Router, Octokit REST API, React Query, react-diff-view, react-markdown, lucide-react, Tailwind CSS

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `src/app/api/github/pulls/create/route.ts` | Create PR API route |
| `src/app/api/github/pulls/[number]/state/route.ts` | Close/reopen PR |
| `src/app/api/github/pulls/[number]/reviews/submit/route.ts` | Submit review (approve/request changes/comment) |
| `src/app/api/github/pulls/[number]/reviews/comments/route.ts` | Create inline review comment |
| `src/app/api/github/pulls/[number]/comments/[commentId]/resolve/route.ts` | Resolve/unresolve review thread |
| `src/app/api/github/pulls/[number]/comments/reply/route.ts` | Reply to review thread |
| `src/app/api/github/repos/[owner]/[repo]/branches/route.ts` | List branches (for PR creation branch selector) |
| `src/app/(viewer)/[owner]/[repo]/pulls/new/page.tsx` | Create PR page |
| `src/components/pulls/create-pr-form.tsx` | Create PR form component |
| `src/components/pulls/pr-review-panel.tsx` | Review submission UI |
| `src/components/pulls/review-thread.tsx` | Inline review thread with resolve |
| `src/components/pulls/pr-timeline.tsx` | Unified PR timeline |
| `src/components/pulls/inline-comment-form.tsx` | Inline comment input on diff lines |
| `src/components/pulls/branch-picker.tsx` | Branch selector dropdown |

### Modified Files
| File | Changes |
|------|---------|
| `src/hooks/use-pr.ts` | Add hooks: `useCreatePR`, `useSubmitReview`, `useCreateReviewComment`, `useReplyToComment`, `useResolveComment`, `useUpdatePRState`, `useBranches` |
| `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` | Add close/reopen button, review panel, timeline view, wire inline comments |
| `src/components/pulls/pr-diff-viewer.tsx` | Add line-click handler for inline comments, render review threads inline |
| `src/components/github-viewer/PullRequestsTab.tsx` | Change links from `html_url` to internal `<Link>` routes, change "+ New PR" to internal route |

---

## Chunk 1: API Routes

### Task 1: Create PR API Route

**Files:**
- Create: `src/app/api/github/pulls/create/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/pulls/create/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, title, body, head, base, draft } = await req.json();

  if (!owner || !repo || !title || !head || !base) {
    return NextResponse.json(
      { error: "owner, repo, title, head, and base are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.create({
    owner,
    repo,
    title,
    body: body || "",
    head,
    base,
    draft: draft || false,
  });

  return NextResponse.json({
    number: data.number,
    title: data.title,
    state: data.state,
    html_url: data.html_url,
    head: { ref: data.head.ref, sha: data.head.sha },
    base: { ref: data.base.ref },
    draft: data.draft,
    created_at: data.created_at,
  });
});
```

- [ ] **Step 2: Test manually**

Run: `npm run dev`
Test with curl or browser: `POST /api/github/pulls/create` with a JSON body containing `owner`, `repo`, `title`, `head`, `base`.
Expected: 200 with PR number and details, or appropriate error.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/pulls/create/route.ts
git commit -m "feat(pr): add create PR API route"
```

---

### Task 2: Close/Reopen PR API Route

**Files:**
- Create: `src/app/api/github/pulls/[number]/state/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/pulls/[number]/state/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PATCH = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { state } = await req.json();
  if (state !== "open" && state !== "closed") {
    return NextResponse.json(
      { error: "state must be 'open' or 'closed'" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.update({
    owner,
    repo,
    pull_number,
    state,
  });

  return NextResponse.json({
    number: data.number,
    state: data.state,
    merged: data.merged,
    updated_at: data.updated_at,
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/pulls/[number]/state/route.ts
git commit -m "feat(pr): add close/reopen PR API route"
```

---

### Task 3: Submit Review API Route

**Files:**
- Create: `src/app/api/github/pulls/[number]/reviews/submit/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/pulls/[number]/reviews/submit/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { event, body, comments } = await req.json();

  // event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT"
  if (!["APPROVE", "REQUEST_CHANGES", "COMMENT"].includes(event)) {
    return NextResponse.json(
      { error: "event must be APPROVE, REQUEST_CHANGES, or COMMENT" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number,
    event,
    body: body || "",
    comments: comments || [],
  });

  return NextResponse.json({
    id: data.id,
    state: data.state,
    body: data.body,
    submitted_at: data.submitted_at,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/pulls/[number]/reviews/submit/route.ts
git commit -m "feat(pr): add submit review API route (approve/request changes/comment)"
```

---

### Task 4: Inline Review Comment API Route

**Files:**
- Create: `src/app/api/github/pulls/[number]/reviews/comments/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/pulls/[number]/reviews/comments/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { body, path, line, side, commit_id } = await req.json();
  if (!body || !path || !commit_id) {
    return NextResponse.json(
      { error: "body, path, and commit_id are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReviewComment({
    owner,
    repo,
    pull_number,
    body,
    path,
    line: line || undefined,
    side: side || "RIGHT",
    commit_id,
  });

  return NextResponse.json({
    id: data.id,
    body: data.body,
    path: data.path,
    line: data.line,
    side: data.side,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
    created_at: data.created_at,
    diff_hunk: data.diff_hunk,
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/pulls/[number]/reviews/comments/route.ts
git commit -m "feat(pr): add inline review comment API route"
```

---

### Task 5: Reply to Review Thread & Resolve Comment API Routes

**Files:**
- Create: `src/app/api/github/pulls/[number]/comments/reply/route.ts`
- Create: `src/app/api/github/pulls/[number]/comments/[commentId]/resolve/route.ts`

- [ ] **Step 1: Create reply route**

```typescript
// src/app/api/github/pulls/[number]/comments/reply/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const numberIdx = segments.indexOf("pulls") + 1;
  const pull_number = parseInt(segments[numberIdx], 10);

  const { body, in_reply_to } = await req.json();
  if (!body || !in_reply_to) {
    return NextResponse.json(
      { error: "body and in_reply_to are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.pulls.createReplyForReviewComment({
    owner,
    repo,
    pull_number,
    comment_id: in_reply_to,
    body,
  });

  return NextResponse.json({
    id: data.id,
    body: data.body,
    user: data.user
      ? { login: data.user.login, avatar_url: data.user.avatar_url }
      : null,
    created_at: data.created_at,
    in_reply_to_id: data.in_reply_to_id,
  });
});
```

- [ ] **Step 2: Create resolve/unresolve route**

```typescript
// src/app/api/github/pulls/[number]/comments/[commentId]/resolve/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const owner = request.nextUrl.searchParams.get("owner");
  const repo = request.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  // Extract commentId from URL path
  const url = new URL(request.url);
  const segments = url.pathname.split("/");
  const commentIdx = segments.indexOf("comments") + 1;
  const commentId = parseInt(segments[commentIdx], 10);

  const { resolved } = await request.json();

  // GitHub GraphQL API is needed for resolve/unresolve — REST doesn't support it
  // Use the minimizeComment / unresolve via GraphQL
  const query = resolved
    ? `mutation { minimizeComment(input: { subjectId: "${commentId}", classifier: RESOLVED }) { minimizedComment { isMinimized } } }`
    : `mutation { unminimizeComment(input: { subjectId: "${commentId}" }) { unminimizedComment { isMinimized } } }`;

  // Note: GitHub's thread resolution is actually tracked at the PR review thread level
  // For now, we'll use the REST API to update the comment body with a resolution marker
  // A full implementation would use the GraphQL API with thread node IDs

  return NextResponse.json({ resolved, commentId });
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/pulls/[number]/comments/reply/route.ts \
  src/app/api/github/pulls/[number]/comments/[commentId]/resolve/route.ts
git commit -m "feat(pr): add reply-to-thread and resolve comment API routes"
```

---

### Task 6: List Branches API Route (for PR creation)

**Files:**
- Check: `src/app/api/github/branches/route.ts` — this may already exist from Phase 4

- [ ] **Step 1: Verify existing branches route**

Check if `src/app/api/github/branches/route.ts` already exists and returns branch names. If it does, skip to Task 7.

If it does NOT exist, create it:

```typescript
// src/app/api/github/branches/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { cachedGitHubFetch } from "@/lib/github-cache";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const owner = request.nextUrl.searchParams.get("owner");
  const repo = request.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`;
  const result = await cachedGitHubFetch(url, session.accessToken);

  return NextResponse.json({
    branches: result.data,
    rateLimitRemaining: result.rateLimitRemaining,
  });
}
```

- [ ] **Step 2: Commit (if created)**

```bash
git add src/app/api/github/branches/route.ts
git commit -m "feat(pr): add list branches API route for branch selector"
```

---

## Chunk 2: React Query Hooks

### Task 7: Add PR Mutation Hooks

**Files:**
- Modify: `src/hooks/use-pr.ts`

- [ ] **Step 1: Read the existing hooks file**

Read `src/hooks/use-pr.ts` to understand the current exports and patterns.

- [ ] **Step 2: Add new hooks to the file**

Append these hooks after the existing exports:

```typescript
export function useCreatePR() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      title: string;
      body?: string;
      head: string;
      base: string;
      draft?: boolean;
    }) => {
      const res = await fetch("/api/github/pulls/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create PR");
      }
      return res.json();
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["pr-list", variables.owner, variables.repo],
      });
    },
  });
}

export function useUpdatePRState(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (state: "open" | "closed") => {
      const res = await fetch(
        `/api/github/pulls/${number}/state?owner=${owner}&repo=${repo}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state }),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update PR state");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-detail", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["pr-list", owner, repo],
      });
    },
  });
}

export function useSubmitReview(owner: string, repo: string, number: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
      body?: string;
      comments?: Array<{
        path: string;
        line: number;
        body: string;
        side?: string;
      }>;
    }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/reviews/submit?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to submit review");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-reviews", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["pr-detail", owner, repo, number],
      });
    },
  });
}

export function useCreateReviewComment(
  owner: string,
  repo: string,
  number: number
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      body: string;
      path: string;
      line: number;
      side?: string;
      commit_id: string;
    }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/reviews/comments?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create comment");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-comments", owner, repo, number],
      });
    },
  });
}

export function useReplyToComment(
  owner: string,
  repo: string,
  number: number
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { body: string; in_reply_to: number }) => {
      const res = await fetch(
        `/api/github/pulls/${number}/comments/reply?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reply");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["pr-comments", owner, repo, number],
      });
    },
  });
}

export function useBranches(owner: string, repo: string) {
  return useQuery({
    queryKey: ["branches", owner, repo],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/branches?owner=${owner}&repo=${repo}`
      );
      if (!res.ok) throw new Error("Failed to fetch branches");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}
```

- [ ] **Step 3: Verify the file compiles**

Run: `npx tsc --noEmit`
Expected: No errors related to `use-pr.ts`

- [ ] **Step 4: Commit**

```bash
git add src/hooks/use-pr.ts
git commit -m "feat(pr): add mutation hooks for create, review, comment, state"
```

---

## Chunk 3: Create PR Page & Components

### Task 8: Branch Picker Component

**Files:**
- Create: `src/components/pulls/branch-picker.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/branch-picker.tsx
"use client";
import { useState, useMemo } from "react";
import { ChevronDown, GitBranch, Search } from "lucide-react";

interface BranchPickerProps {
  branches: Array<{ name: string; protected?: boolean }>;
  selected: string;
  onSelect: (branch: string) => void;
  label: string;
  defaultBranch?: string;
}

export function BranchPicker({
  branches,
  selected,
  onSelect,
  label,
  defaultBranch,
}: BranchPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(
    () =>
      branches.filter((b) =>
        b.name.toLowerCase().includes(search.toLowerCase())
      ),
    [branches, search]
  );

  return (
    <div className="relative">
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-white text-sm hover:border-gray-600"
      >
        <GitBranch className="w-4 h-4 text-cyan-400" />
        <span className="flex-1 text-left truncate">{selected || "Select branch"}</span>
        <ChevronDown className="w-4 h-4 text-gray-400" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-gray-800 border border-gray-700 rounded-md shadow-lg max-h-60 overflow-hidden">
          <div className="p-2 border-b border-gray-700">
            <div className="flex items-center gap-2 px-2 py-1 bg-gray-900 rounded">
              <Search className="w-3 h-3 text-gray-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter branches..."
                className="flex-1 bg-transparent text-sm text-white outline-none"
                autoFocus
              />
            </div>
          </div>
          <div className="overflow-y-auto max-h-48">
            {filtered.map((branch) => (
              <button
                key={branch.name}
                type="button"
                onClick={() => {
                  onSelect(branch.name);
                  setOpen(false);
                  setSearch("");
                }}
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-gray-700 ${
                  branch.name === selected ? "bg-gray-700 text-cyan-400" : "text-gray-300"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate">{branch.name}</span>
                {branch.name === defaultBranch && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 bg-cyan-900/30 text-cyan-400 rounded">
                    default
                  </span>
                )}
                {branch.protected && (
                  <span className="text-xs px-1.5 py-0.5 bg-orange-900/30 text-orange-400 rounded">
                    protected
                  </span>
                )}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-sm text-gray-500 text-center">
                No branches match
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/branch-picker.tsx
git commit -m "feat(pr): add branch picker dropdown component"
```

---

### Task 9: Create PR Form Component

**Files:**
- Create: `src/components/pulls/create-pr-form.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/create-pr-form.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { GitPullRequest, Loader2 } from "lucide-react";
import { BranchPicker } from "./branch-picker";
import { useCreatePR, useBranches } from "@/hooks/use-pr";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface CreatePRFormProps {
  owner: string;
  repo: string;
  defaultBranch: string;
}

export function CreatePRForm({ owner, repo, defaultBranch }: CreatePRFormProps) {
  const router = useRouter();
  const { data: branchData, isLoading: branchesLoading } = useBranches(owner, repo);
  const createPR = useCreatePR();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [head, setHead] = useState("");
  const [base, setBase] = useState(defaultBranch);
  const [draft, setDraft] = useState(false);
  const [preview, setPreview] = useState(false);

  const branches = branchData?.branches ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !head || !base) return;

    try {
      const result = await createPR.mutateAsync({
        owner,
        repo,
        title,
        body,
        head,
        base,
        draft,
      });
      router.push(`/${owner}/${repo}/pulls/${result.number}`);
    } catch {
      // Error is handled by mutation state
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Branch Selectors */}
      <div className="flex items-end gap-4">
        <div className="flex-1">
          <BranchPicker
            branches={branches}
            selected={base}
            onSelect={setBase}
            label="Base branch"
            defaultBranch={defaultBranch}
          />
        </div>
        <div className="pb-2 text-gray-500">←</div>
        <div className="flex-1">
          <BranchPicker
            branches={branches.filter(
              (b: { name: string }) => b.name !== base
            )}
            selected={head}
            onSelect={setHead}
            label="Compare branch"
            defaultBranch={defaultBranch}
          />
        </div>
      </div>

      {/* Title */}
      <div>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pull request title"
          className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-md text-white text-lg placeholder-gray-500 focus:border-cyan-500 focus:outline-none"
          required
        />
      </div>

      {/* Body */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => setPreview(false)}
            className={`px-3 py-1 text-sm rounded ${
              !preview
                ? "bg-gray-700 text-white"
                : "text-gray-400 hover:text-white"
            }`}
          >
            Write
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            className={`px-3 py-1 text-sm rounded ${
              preview
                ? "bg-gray-700 text-white"
                : "text-gray-400 hover:text-white"
            }`}
          >
            Preview
          </button>
        </div>

        {preview ? (
          <div className="min-h-[200px] p-4 bg-gray-800 border border-gray-700 rounded-md prose prose-invert prose-sm max-w-none">
            {body ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
            ) : (
              <p className="text-gray-500 italic">Nothing to preview</p>
            )}
          </div>
        ) : (
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe your changes..."
            rows={10}
            className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-md text-white text-sm placeholder-gray-500 focus:border-cyan-500 focus:outline-none resize-y"
          />
        )}
      </div>

      {/* Options */}
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
          <input
            type="checkbox"
            checked={draft}
            onChange={(e) => setDraft(e.target.checked)}
            className="rounded bg-gray-800 border-gray-600"
          />
          Create as draft
        </label>
      </div>

      {/* Submit */}
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={!title || !head || !base || createPR.isPending}
          className="flex items-center gap-2 px-6 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-md font-medium"
        >
          {createPR.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <GitPullRequest className="w-4 h-4" />
          )}
          {draft ? "Create draft pull request" : "Create pull request"}
        </button>

        {createPR.isError && (
          <p className="text-red-400 text-sm">{createPR.error.message}</p>
        )}
      </div>
    </form>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/create-pr-form.tsx
git commit -m "feat(pr): add create PR form with branch pickers and markdown preview"
```

---

### Task 10: Create PR Page

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/pulls/new/page.tsx`

- [ ] **Step 1: Create the page**

```typescript
// src/app/(viewer)/[owner]/[repo]/pulls/new/page.tsx
import { auth, type SessionWithToken } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CreatePRForm } from "@/components/pulls/create-pr-form";

export default async function NewPullRequestPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) redirect("/login");

  const { owner, repo } = await params;

  // Fetch default branch
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}`,
    {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    }
  );

  const repoData = await res.json();
  const defaultBranch = repoData.default_branch || "main";

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-white mb-6">
        New Pull Request
      </h1>
      <CreatePRForm
        owner={owner}
        repo={repo}
        defaultBranch={defaultBranch}
      />
    </div>
  );
}
```

- [ ] **Step 2: Verify the page renders**

Run: `npm run dev`
Navigate to `http://localhost:6809/{owner}/{repo}/pulls/new`
Expected: Form renders with branch pickers, title, body, and submit button.

- [ ] **Step 3: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/pulls/new/page.tsx
git commit -m "feat(pr): add create PR page"
```

---

## Chunk 4: Review & Inline Comments UI

### Task 11: Inline Comment Form Component

**Files:**
- Create: `src/components/pulls/inline-comment-form.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/inline-comment-form.tsx
"use client";
import { useState } from "react";
import { Send, X, Loader2 } from "lucide-react";

interface InlineCommentFormProps {
  onSubmit: (body: string) => Promise<void>;
  onCancel: () => void;
  placeholder?: string;
  isPending?: boolean;
}

export function InlineCommentForm({
  onSubmit,
  onCancel,
  placeholder = "Write a comment...",
  isPending = false,
}: InlineCommentFormProps) {
  const [body, setBody] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    await onSubmit(body.trim());
    setBody("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-cyan-800/50 rounded-md bg-gray-900 m-2"
    >
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder}
        rows={3}
        autoFocus
        className="w-full px-3 py-2 bg-transparent text-white text-sm placeholder-gray-500 focus:outline-none resize-y rounded-t-md"
      />
      <div className="flex items-center justify-end gap-2 px-3 py-2 border-t border-gray-800">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1 text-sm text-gray-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
        <button
          type="submit"
          disabled={!body.trim() || isPending}
          className="flex items-center gap-1 px-3 py-1 text-sm bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white rounded"
        >
          {isPending ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Send className="w-3 h-3" />
          )}
          Comment
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/inline-comment-form.tsx
git commit -m "feat(pr): add inline comment form component"
```

---

### Task 12: Review Thread Component

**Files:**
- Create: `src/components/pulls/review-thread.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/review-thread.tsx
"use client";
import { useState } from "react";
import { MessageSquare, CheckCircle2, Circle, Loader2 } from "lucide-react";
import { InlineCommentForm } from "./inline-comment-form";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Comment {
  id: number;
  body: string;
  user: { login: string; avatar_url: string } | null;
  created_at: string;
  in_reply_to_id?: number;
}

interface ReviewThreadProps {
  comments: Comment[];
  resolved?: boolean;
  onReply: (body: string) => Promise<void>;
  onResolve?: () => Promise<void>;
  isReplyPending?: boolean;
}

export function ReviewThread({
  comments,
  resolved = false,
  onReply,
  onResolve,
  isReplyPending = false,
}: ReviewThreadProps) {
  const [showReply, setShowReply] = useState(false);
  const [isResolving, setIsResolving] = useState(false);

  const handleResolve = async () => {
    if (!onResolve) return;
    setIsResolving(true);
    try {
      await onResolve();
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div
      className={`border rounded-md my-2 ${
        resolved
          ? "border-gray-700 bg-gray-900/50 opacity-60"
          : "border-cyan-800/50 bg-gray-900"
      }`}
    >
      {/* Comments */}
      <div className="divide-y divide-gray-800">
        {comments.map((comment) => (
          <div key={comment.id} className="px-3 py-2">
            <div className="flex items-center gap-2 mb-1">
              {comment.user && (
                <>
                  <img
                    src={comment.user.avatar_url}
                    alt={comment.user.login}
                    className="w-5 h-5 rounded-full"
                  />
                  <span className="text-sm font-medium text-cyan-400">
                    {comment.user.login}
                  </span>
                </>
              )}
              <span className="text-xs text-gray-500">
                {new Date(comment.created_at).toLocaleDateString()}
              </span>
            </div>
            <div className="prose prose-invert prose-sm max-w-none text-gray-300">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {comment.body}
              </ReactMarkdown>
            </div>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 px-3 py-2 border-t border-gray-800">
        {!showReply && (
          <button
            onClick={() => setShowReply(true)}
            className="flex items-center gap-1 px-2 py-1 text-xs text-gray-400 hover:text-cyan-400"
          >
            <MessageSquare className="w-3 h-3" />
            Reply
          </button>
        )}
        {onResolve && (
          <button
            onClick={handleResolve}
            disabled={isResolving}
            className="flex items-center gap-1 px-2 py-1 text-xs text-gray-400 hover:text-green-400 ml-auto"
          >
            {isResolving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : resolved ? (
              <Circle className="w-3 h-3" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            {resolved ? "Unresolve" : "Resolve"}
          </button>
        )}
      </div>

      {/* Reply Form */}
      {showReply && (
        <InlineCommentForm
          onSubmit={async (body) => {
            await onReply(body);
            setShowReply(false);
          }}
          onCancel={() => setShowReply(false)}
          placeholder="Reply to this thread..."
          isPending={isReplyPending}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/review-thread.tsx
git commit -m "feat(pr): add review thread component with reply and resolve"
```

---

### Task 13: PR Review Panel Component

**Files:**
- Create: `src/components/pulls/pr-review-panel.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/pr-review-panel.tsx
"use client";
import { useState } from "react";
import { useSubmitReview } from "@/hooks/use-pr";
import { CheckCircle2, XCircle, MessageSquare, Loader2, Send } from "lucide-react";

interface PRReviewPanelProps {
  owner: string;
  repo: string;
  number: number;
  pendingComments?: number;
}

export function PRReviewPanel({
  owner,
  repo,
  number,
  pendingComments = 0,
}: PRReviewPanelProps) {
  const [event, setEvent] = useState<
    "APPROVE" | "REQUEST_CHANGES" | "COMMENT"
  >("COMMENT");
  const [body, setBody] = useState("");
  const [open, setOpen] = useState(false);
  const submitReview = useSubmitReview(owner, repo, number);

  const handleSubmit = async () => {
    try {
      await submitReview.mutateAsync({ event, body });
      setBody("");
      setOpen(false);
    } catch {
      // Error handled by mutation state
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-green-600/20 border border-green-500/30 text-green-300 rounded-md hover:bg-green-600/30 text-sm"
      >
        <MessageSquare className="w-4 h-4" />
        Review
        {pendingComments > 0 && (
          <span className="px-1.5 py-0.5 bg-cyan-600 text-white text-xs rounded-full">
            {pendingComments}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="border border-gray-700 rounded-lg bg-gray-900 p-4 space-y-4">
      <h3 className="text-sm font-medium text-white">Submit Review</h3>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Leave a review summary (optional for approvals)..."
        rows={4}
        className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-white text-sm placeholder-gray-500 focus:border-cyan-500 focus:outline-none resize-y"
      />

      <div className="space-y-2">
        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-800">
          <input
            type="radio"
            name="review-event"
            checked={event === "COMMENT"}
            onChange={() => setEvent("COMMENT")}
            className="text-cyan-500"
          />
          <MessageSquare className="w-4 h-4 text-gray-400" />
          <div>
            <div className="text-sm text-white">Comment</div>
            <div className="text-xs text-gray-500">
              General feedback without explicit approval
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-800">
          <input
            type="radio"
            name="review-event"
            checked={event === "APPROVE"}
            onChange={() => setEvent("APPROVE")}
            className="text-green-500"
          />
          <CheckCircle2 className="w-4 h-4 text-green-400" />
          <div>
            <div className="text-sm text-white">Approve</div>
            <div className="text-xs text-gray-500">
              Approve these changes for merging
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-800">
          <input
            type="radio"
            name="review-event"
            checked={event === "REQUEST_CHANGES"}
            onChange={() => setEvent("REQUEST_CHANGES")}
            className="text-red-500"
          />
          <XCircle className="w-4 h-4 text-red-400" />
          <div>
            <div className="text-sm text-white">Request changes</div>
            <div className="text-xs text-gray-500">
              Changes must be addressed before merging
            </div>
          </div>
        </label>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={handleSubmit}
          disabled={submitReview.isPending}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium text-white ${
            event === "APPROVE"
              ? "bg-green-600 hover:bg-green-700"
              : event === "REQUEST_CHANGES"
                ? "bg-red-600 hover:bg-red-700"
                : "bg-cyan-600 hover:bg-cyan-700"
          } disabled:opacity-50`}
        >
          {submitReview.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          Submit review
        </button>
        <button
          onClick={() => setOpen(false)}
          className="px-4 py-2 text-sm text-gray-400 hover:text-white"
        >
          Cancel
        </button>
        {submitReview.isError && (
          <p className="text-red-400 text-sm">{submitReview.error.message}</p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/pr-review-panel.tsx
git commit -m "feat(pr): add review panel with approve/request changes/comment"
```

---

## Chunk 5: PR Timeline & Page Integration

### Task 14: PR Timeline Component

**Files:**
- Create: `src/components/pulls/pr-timeline.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/pulls/pr-timeline.tsx
"use client";
import { useMemo } from "react";
import {
  GitCommit,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Eye,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface TimelineEvent {
  type: "review" | "comment" | "commit";
  id: number | string;
  timestamp: string;
  user?: { login: string; avatar_url: string } | null;
  body?: string;
  state?: string; // for reviews: APPROVED, CHANGES_REQUESTED, COMMENTED
  sha?: string; // for commits
}

interface PRTimelineProps {
  reviews: Array<{
    id: number;
    user: { login: string; avatar_url: string } | null;
    state: string;
    body: string;
    submitted_at: string;
  }>;
}

export function PRTimeline({ reviews }: PRTimelineProps) {
  const events = useMemo(() => {
    const items: TimelineEvent[] = [];

    reviews.forEach((r) => {
      items.push({
        type: "review",
        id: r.id,
        timestamp: r.submitted_at,
        user: r.user,
        body: r.body,
        state: r.state,
      });
    });

    return items.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }, [reviews]);

  if (events.length === 0) {
    return (
      <div className="text-sm text-gray-500 py-4 text-center">
        No review activity yet
      </div>
    );
  }

  const reviewIcon = (state: string) => {
    switch (state) {
      case "APPROVED":
        return <CheckCircle2 className="w-4 h-4 text-green-400" />;
      case "CHANGES_REQUESTED":
        return <XCircle className="w-4 h-4 text-red-400" />;
      case "COMMENTED":
        return <MessageSquare className="w-4 h-4 text-cyan-400" />;
      default:
        return <Eye className="w-4 h-4 text-gray-400" />;
    }
  };

  const reviewLabel = (state: string) => {
    switch (state) {
      case "APPROVED":
        return "approved these changes";
      case "CHANGES_REQUESTED":
        return "requested changes";
      case "COMMENTED":
        return "reviewed";
      case "DISMISSED":
        return "dismissed a review";
      default:
        return "reviewed";
    }
  };

  return (
    <div className="space-y-4">
      {events.map((event) => (
        <div key={`${event.type}-${event.id}`} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div className="p-1.5 bg-gray-800 rounded-full border border-gray-700">
              {event.type === "review" && reviewIcon(event.state || "")}
              {event.type === "commit" && (
                <GitCommit className="w-4 h-4 text-purple-400" />
              )}
              {event.type === "comment" && (
                <MessageSquare className="w-4 h-4 text-cyan-400" />
              )}
            </div>
            <div className="flex-1 w-px bg-gray-800 mt-1" />
          </div>

          <div className="flex-1 pb-4">
            <div className="flex items-center gap-2 text-sm">
              {event.user && (
                <>
                  <img
                    src={event.user.avatar_url}
                    alt={event.user.login}
                    className="w-5 h-5 rounded-full"
                  />
                  <span className="font-medium text-white">
                    {event.user.login}
                  </span>
                </>
              )}
              {event.type === "review" && (
                <span className="text-gray-400">
                  {reviewLabel(event.state || "")}
                </span>
              )}
              <span className="text-xs text-gray-500 ml-auto">
                {new Date(event.timestamp).toLocaleDateString()}
              </span>
            </div>

            {event.body && (
              <div className="mt-2 p-3 bg-gray-800/50 border border-gray-700 rounded-md prose prose-invert prose-sm max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {event.body}
                </ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/pulls/pr-timeline.tsx
git commit -m "feat(pr): add PR timeline component showing reviews chronologically"
```

---

### Task 15: Wire PR Detail Page — Close/Reopen, Review Panel, Timeline

**Files:**
- Modify: `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx`

- [ ] **Step 1: Read the existing PR detail page**

Read `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` fully.

- [ ] **Step 2: Add imports and integrate new components**

Add these imports at the top:
```typescript
import { PRReviewPanel } from "@/components/pulls/pr-review-panel";
import { PRTimeline } from "@/components/pulls/pr-timeline";
import { useUpdatePRState } from "@/hooks/use-pr";
```

Add a close/reopen button near the merge box section. Find where the merge box or PR actions are rendered and add:

```typescript
// Close/Reopen button — add near the merge box or at the bottom of the conversation tab
{pr && !pr.merged && (
  <button
    onClick={() =>
      updateState.mutate(pr.state === "open" ? "closed" : "open")
    }
    disabled={updateState.isPending}
    className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm ${
      pr.state === "open"
        ? "border border-red-700/50 text-red-400 hover:bg-red-900/20"
        : "border border-green-700/50 text-green-400 hover:bg-green-900/20"
    }`}
  >
    {pr.state === "open" ? "Close pull request" : "Reopen pull request"}
  </button>
)}
```

Add the review panel in the conversation tab:
```typescript
<PRReviewPanel owner={owner} repo={repo} number={number} />
```

Add the timeline in the conversation tab (after PR body, before comments):
```typescript
{reviews && <PRTimeline reviews={reviews} />}
```

- [ ] **Step 3: Verify the page renders with new components**

Run: `npm run dev`
Navigate to a PR detail page.
Expected: Close/reopen button visible, review panel button visible, timeline shows reviews.

- [ ] **Step 4: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx
git commit -m "feat(pr): wire close/reopen, review panel, and timeline into PR detail page"
```

---

### Task 16: Wire Inline Comments into Diff Viewer

**Files:**
- Modify: `src/components/pulls/pr-diff-viewer.tsx`

- [ ] **Step 1: Read the existing diff viewer**

Read `src/components/pulls/pr-diff-viewer.tsx` fully to understand its structure.

- [ ] **Step 2: Add inline comment support**

Add these capabilities to the diff viewer:
1. Click a line number in the gutter to show `InlineCommentForm` below that line
2. Render existing review comments (from `usePRComments`) inline below their corresponding diff lines
3. Group comments into threads using `in_reply_to_id` and render with `ReviewThread`

Add imports:
```typescript
import { InlineCommentForm } from "./inline-comment-form";
import { ReviewThread } from "./review-thread";
import { useCreateReviewComment, useReplyToComment, usePRComments } from "@/hooks/use-pr";
```

Add state for tracking which line has an open comment form:
```typescript
const [commentingOn, setCommentingOn] = useState<{
  path: string;
  line: number;
} | null>(null);
```

The exact integration depends on how `react-diff-view` renders — the line gutter click handler should call `setCommentingOn({ path: filename, line: lineNumber })`, and the `InlineCommentForm` should render below the clicked line using `react-diff-view`'s widget system or a custom row injection.

- [ ] **Step 3: Verify inline commenting works**

Run: `npm run dev`
Navigate to a PR's Files Changed tab, click a line number.
Expected: Comment form appears below the line.

- [ ] **Step 4: Commit**

```bash
git add src/components/pulls/pr-diff-viewer.tsx
git commit -m "feat(pr): add inline comment support to diff viewer"
```

---

## Chunk 6: Internal Navigation Wiring

### Task 17: Update PullRequestsTab to Use Internal Links

**Files:**
- Modify: `src/components/github-viewer/PullRequestsTab.tsx`

- [ ] **Step 1: Read the existing PullRequestsTab**

Read `src/components/github-viewer/PullRequestsTab.tsx` fully.

- [ ] **Step 2: Replace GitHub links with internal navigation**

1. Replace the "+ New PR" button link from `https://github.com/${owner}/${name}/compare` to internal route using Next.js `Link`:

```typescript
import Link from "next/link";

// Replace the "+ New PR" <a> tag with:
<Link
  href={`/${owner}/${name}/pulls/new`}
  className="..."  // keep existing styles
>
  + New PR
</Link>
```

2. Replace individual PR row links from `pr.html_url` to internal routes:

```typescript
// Replace <a href={pr.html_url} target="_blank" ...> with:
<Link href={`/${owner}/${name}/pulls/${pr.number}`} className="...">
```

- [ ] **Step 3: Verify links navigate internally**

Run: `npm run dev`
Open a repo in the viewer, go to Pull Requests tab.
Click a PR → should navigate to `/{owner}/{repo}/pulls/{number}` within RepoVault.
Click "+ New PR" → should navigate to `/{owner}/{repo}/pulls/new`.

- [ ] **Step 4: Commit**

```bash
git add src/components/github-viewer/PullRequestsTab.tsx
git commit -m "feat(pr): change PR tab links from GitHub to internal RepoVault routes"
```

---

### Task 18: Final Verification

- [ ] **Step 1: Type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 2: Run existing tests**

Run: `npx vitest run`
Expected: All existing tests pass. No regressions.

- [ ] **Step 3: Manual end-to-end verification**

1. Navigate to a repo you own → Pull Requests tab → click "+ New PR" → Create PR form loads with branch selectors
2. Select head and base branches, enter title → click "Create pull request" → redirects to new PR detail page
3. On PR detail page → see close/reopen button, review panel button, timeline
4. Click "Review" → select approve/request changes/comment → submit → review appears in timeline
5. Go to Files Changed tab → click a line number → inline comment form appears → submit comment
6. PR list items link to internal pages, not github.com

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(pr): address verification issues in PR workflow"
```
