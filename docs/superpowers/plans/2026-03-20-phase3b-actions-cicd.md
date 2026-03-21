# Phase 3B — Actions/CI-CD Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add full GitHub Actions workflow monitoring and management to the viewer, including workflow runs, job logs, artifact downloads, workflow dispatch, secrets/variables management, environment config, and runner status.

**Architecture:** 13 API routes under `src/app/api/github/actions/` using the existing `withGitHubSession` + Octokit pattern. TanStack Query hooks in `src/hooks/use-actions.ts`. A new "Actions" tab in the viewer layout with 5 page routes and 12 components. Zustand store for UI state. Smart polling for in-progress runs.

**Tech Stack:** Next.js API routes, Octokit, TanStack Query, Zustand, `libsodium-wrappers`, `yaml`, `ansi-to-html`, Vitest

**Spec:** `docs/superpowers/specs/2026-03-20-phase3-actions-ai-design.md` — Phase 3B section

---

## Chunk 1: Dependencies + API Routes

### Task 1: Install dependencies

- [ ] **Step 1: Install packages**

```bash
npm install libsodium-wrappers yaml ansi-to-html
npm install -D @types/libsodium-wrappers
```

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add libsodium-wrappers, yaml, ansi-to-html dependencies"
```

### Task 2: Workflows + Runs API routes

Create `src/app/api/github/actions/workflows/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listRepoWorkflows({ owner, repo });
  return NextResponse.json(data);
});
```

Create `src/app/api/github/actions/runs/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const branch = req.nextUrl.searchParams.get("branch") || undefined;
  const event = req.nextUrl.searchParams.get("event") || undefined;
  const status = req.nextUrl.searchParams.get("status") || undefined;
  const workflowId = req.nextUrl.searchParams.get("workflow_id") || undefined;
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1");
  const perPage = parseInt(req.nextUrl.searchParams.get("per_page") || "20");

  const params: Record<string, unknown> = { owner, repo, page, per_page: perPage };
  if (branch) params.branch = branch;
  if (event) params.event = event;
  if (status) params.status = status;

  let data;
  if (workflowId) {
    const result = await octokit.rest.actions.listWorkflowRuns({
      ...params,
      workflow_id: parseInt(workflowId),
    } as Parameters<typeof octokit.rest.actions.listWorkflowRuns>[0]);
    data = result.data;
  } else {
    const result = await octokit.rest.actions.listWorkflowRunsForRepo(
      params as Parameters<typeof octokit.rest.actions.listWorkflowRunsForRepo>[0]
    );
    data = result.data;
  }

  return NextResponse.json(data);
});
```

- [ ] **Step 1: Create both files as specified**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/actions/workflows/ src/app/api/github/actions/runs/route.ts
git commit -m "feat: add workflows and runs API routes"
```

### Task 3: Run detail + Jobs + Re-run API routes

Create `src/app/api/github/actions/runs/[runId]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const runId = req.nextUrl.pathname.split("/").at(-1);
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.getWorkflowRun({
    owner, repo, run_id: parseInt(runId),
  });
  return NextResponse.json(data);
});

export const POST = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const runId = req.nextUrl.pathname.split("/").at(-1);
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action || "rerun";

  if (action === "rerun-failed") {
    await octokit.rest.actions.reRunWorkflowFailedJobs({
      owner, repo, run_id: parseInt(runId),
    });
  } else {
    await octokit.rest.actions.reRunWorkflow({
      owner, repo, run_id: parseInt(runId),
    });
  }

  return NextResponse.json({ success: true });
});
```

Create `src/app/api/github/actions/runs/[runId]/jobs/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const runIdIdx = segments.indexOf("runs") + 1;
  const runId = segments[runIdIdx];
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listJobsForWorkflowRun({
    owner, repo, run_id: parseInt(runId),
  });
  return NextResponse.json(data);
});
```

Create `src/app/api/github/actions/runs/[runId]/artifacts/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const runIdIdx = segments.indexOf("runs") + 1;
  const runId = segments[runIdIdx];
  if (!owner || !repo || !runId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listWorkflowRunArtifacts({
    owner, repo, run_id: parseInt(runId),
  });
  return NextResponse.json(data);
});
```

- [ ] **Step 1: Create all three files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/actions/runs/\[runId\]/
git commit -m "feat: add run detail, jobs, artifacts, and re-run API routes"
```

### Task 4: Job logs + Artifact download API routes

Create `src/app/api/github/actions/jobs/[jobId]/logs/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const jobIdIdx = segments.indexOf("jobs") + 1;
  const jobId = segments[jobIdIdx];
  if (!owner || !repo || !jobId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const tail = parseInt(req.nextUrl.searchParams.get("tail") || "0");

  const { data } = await octokit.rest.actions.downloadJobLogsForWorkflowRun({
    owner, repo, job_id: parseInt(jobId),
  });

  // data is a redirect URL string — fetch the actual log content
  const logText = typeof data === "string" ? data : new TextDecoder().decode(data as ArrayBuffer);

  if (tail > 0) {
    const lines = logText.split("\n");
    return NextResponse.json({ content: lines.slice(-tail).join("\n"), totalLines: lines.length });
  }

  return NextResponse.json({ content: logText, totalLines: logText.split("\n").length });
});
```

Create `src/app/api/github/actions/artifacts/[artifactId]/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const artifactIdIdx = segments.indexOf("artifacts") + 1;
  const artifactId = segments[artifactIdIdx];
  if (!owner || !repo || !artifactId) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { url } = await octokit.rest.actions.downloadArtifact({
    owner, repo, artifact_id: parseInt(artifactId), archive_format: "zip",
  });

  return NextResponse.json({ downloadUrl: url });
});
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/actions/jobs/ src/app/api/github/actions/artifacts/
git commit -m "feat: add job logs and artifact download API routes"
```

### Task 5: Dispatch API route

Create `src/app/api/github/actions/dispatch/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, workflow_id, ref, inputs } = await req.json();
  if (!owner || !repo || !workflow_id || !ref) {
    return NextResponse.json({ error: "owner, repo, workflow_id, ref required" }, { status: 400 });
  }

  await octokit.rest.actions.createWorkflowDispatch({
    owner, repo, workflow_id: parseInt(workflow_id), ref, inputs: inputs || {},
  });

  return NextResponse.json({ success: true });
});
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/actions/dispatch/
git commit -m "feat: add workflow dispatch API route"
```

### Task 6: Secrets + Variables API routes

Create `src/app/api/github/actions/secrets/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import _sodium from "libsodium-wrappers";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listRepoSecrets({ owner, repo });
  return NextResponse.json(data);
});

export const PUT = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || !value) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  // Get repo public key for encryption
  const { data: keyData } = await octokit.rest.actions.getRepoPublicKey({ owner, repo });

  // Encrypt the secret value with libsodium
  await _sodium.ready;
  const binKey = _sodium.from_base64(keyData.key, _sodium.base64_variants.ORIGINAL);
  const binVal = _sodium.from_string(value);
  const encBytes = _sodium.crypto_box_seal(binVal, binKey);
  const encrypted = _sodium.to_base64(encBytes, _sodium.base64_variants.ORIGINAL);

  await octokit.rest.actions.createOrUpdateRepoSecret({
    owner, repo, secret_name: name,
    encrypted_value: encrypted,
    key_id: keyData.key_id,
  });

  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const name = req.nextUrl.searchParams.get("name");
  if (!owner || !repo || !name) {
    return NextResponse.json({ error: "owner, repo, name required" }, { status: 400 });
  }

  await octokit.rest.actions.deleteRepoSecret({ owner, repo, secret_name: name });
  return NextResponse.json({ success: true });
});
```

Create `src/app/api/github/actions/variables/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listRepoVariables({ owner, repo });
  return NextResponse.json(data);
});

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || value === undefined) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  await octokit.rest.actions.createRepoVariable({ owner, repo, name, value });
  return NextResponse.json({ success: true });
});

export const PATCH = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || value === undefined) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  await octokit.rest.actions.updateRepoVariable({ owner, repo, name, value });
  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const name = req.nextUrl.searchParams.get("name");
  if (!owner || !repo || !name) {
    return NextResponse.json({ error: "owner, repo, name required" }, { status: 400 });
  }

  await octokit.rest.actions.deleteRepoVariable({ owner, repo, name });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/actions/secrets/ src/app/api/github/actions/variables/
git commit -m "feat: add secrets and variables API routes with libsodium encryption"
```

### Task 7: Environments + Runners API routes

Create `src/app/api/github/actions/environments/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.request("GET /repos/{owner}/{repo}/environments", { owner, repo });
  return NextResponse.json(data);
});
```

Create `src/app/api/github/actions/environments/[envName]/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const envName = decodeURIComponent(segments.at(-1) || "");
  if (!owner || !repo || !envName) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const { data } = await octokit.request(
    "GET /repos/{owner}/{repo}/environments/{environment_name}",
    { owner, repo, environment_name: envName }
  );
  return NextResponse.json(data);
});

export const PUT = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const segments = req.nextUrl.pathname.split("/");
  const envName = decodeURIComponent(segments.at(-1) || "");
  if (!owner || !repo || !envName) {
    return NextResponse.json({ error: "owner, repo required" }, { status: 400 });
  }

  const body = await req.json();
  const { data } = await octokit.request(
    "PUT /repos/{owner}/{repo}/environments/{environment_name}",
    { owner, repo, environment_name: envName, ...body }
  );
  return NextResponse.json(data);
});
```

Create `src/app/api/github/actions/runners/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const { data } = await octokit.rest.actions.listSelfHostedRunnersForRepo({ owner, repo });
  return NextResponse.json(data);
});
```

- [ ] **Step 1: Create all three files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/actions/environments/ src/app/api/github/actions/runners/
git commit -m "feat: add environments and runners API routes"
```

---

## Chunk 2: Hooks + Store + Layout

### Task 8: TanStack Query hooks

Create `src/hooks/use-actions.ts`:

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

function actionsUrl(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return `/api/github/actions/${path}?${qs}`;
}

// --- Queries ---

export function useWorkflows(owner: string, repo: string) {
  return useQuery({
    queryKey: ["workflows", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("workflows", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch workflows");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useWorkflowRuns(
  owner: string,
  repo: string,
  opts?: { branch?: string; event?: string; status?: string; workflowId?: string; page?: number }
) {
  const params: Record<string, string> = { owner, repo };
  if (opts?.branch) params.branch = opts.branch;
  if (opts?.event) params.event = opts.event;
  if (opts?.status) params.status = opts.status;
  if (opts?.workflowId) params.workflow_id = opts.workflowId;
  if (opts?.page) params.page = opts.page.toString();

  return useQuery({
    queryKey: ["workflow-runs", owner, repo, opts],
    queryFn: async () => {
      const res = await fetch(actionsUrl("runs", params));
      if (!res.ok) throw new Error("Failed to fetch runs");
      return res.json();
    },
    staleTime: 30 * 1000,
  });
}

export function useRun(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["run", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch run");
      return res.json();
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if (data.status === "in_progress" || data.status === "queued") {
        return document.visibilityState === "hidden" ? 30000 : 5000;
      }
      return false;
    },
    refetchIntervalInBackground: true,
  });
}

export function useRunJobs(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["run-jobs", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}/jobs`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch jobs");
      return res.json();
    },
    refetchInterval: (query) => {
      const jobs = query.state.data?.jobs;
      if (!jobs) return false;
      const hasRunning = jobs.some((j: { status: string }) => j.status === "in_progress" || j.status === "queued");
      if (hasRunning) return document.visibilityState === "hidden" ? 30000 : 5000;
      return false;
    },
    refetchIntervalInBackground: true,
  });
}

export function useJobLogs(owner: string, repo: string, jobId: string, tail?: number) {
  const params: Record<string, string> = { owner, repo };
  if (tail) params.tail = tail.toString();

  return useQuery({
    queryKey: ["job-logs", owner, repo, jobId, tail],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`jobs/${jobId}/logs`, params));
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    staleTime: 10 * 1000,
  });
}

export function useArtifacts(owner: string, repo: string, runId: string) {
  return useQuery({
    queryKey: ["artifacts", owner, repo, runId],
    queryFn: async () => {
      const res = await fetch(actionsUrl(`runs/${runId}/artifacts`, { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch artifacts");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useSecrets(owner: string, repo: string) {
  return useQuery({
    queryKey: ["secrets", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("secrets", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch secrets");
      return res.json();
    },
  });
}

export function useVariables(owner: string, repo: string) {
  return useQuery({
    queryKey: ["variables", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("variables", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch variables");
      return res.json();
    },
  });
}

export function useEnvironments(owner: string, repo: string) {
  return useQuery({
    queryKey: ["environments", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("environments", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch environments");
      return res.json();
    },
  });
}

export function useRunners(owner: string, repo: string) {
  return useQuery({
    queryKey: ["runners", owner, repo],
    queryFn: async () => {
      const res = await fetch(actionsUrl("runners", { owner, repo }));
      if (!res.ok) throw new Error("Failed to fetch runners");
      return res.json();
    },
  });
}

// --- Mutations ---

export function useDispatchWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { workflow_id: string; ref: string; inputs?: Record<string, string> }) => {
      const res = await fetch(actionsUrl("dispatch", {}), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to dispatch workflow");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useRerunWorkflow(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { runId: string; action?: "rerun" | "rerun-failed" }) => {
      const res = await fetch(actionsUrl(`runs/${data.runId}`, { owner, repo }), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: data.action || "rerun" }),
      });
      if (!res.ok) throw new Error("Failed to re-run workflow");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflow-runs", owner, repo] });
    },
  });
}

export function useCreateSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("secrets", {}), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to create secret");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useDeleteSecret(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch(actionsUrl("secrets", { owner, repo, name }), { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete secret");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secrets", owner, repo] });
    },
  });
}

export function useCreateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("variables", {}), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to create variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useUpdateVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; value: string }) => {
      const res = await fetch(actionsUrl("variables", {}), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, ...data }),
      });
      if (!res.ok) throw new Error("Failed to update variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}

export function useDeleteVariable(owner: string, repo: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch(actionsUrl("variables", { owner, repo, name }), { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete variable");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["variables", owner, repo] });
    },
  });
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-actions.ts
git commit -m "feat: add TanStack Query hooks for Actions with smart polling"
```

### Task 9: Zustand store

Create `src/stores/actions-ui.ts`:

```typescript
import { create } from "zustand";

interface ActionsUIState {
  selectedJobId: string | null;
  logSearchTerm: string;
  autoRefresh: boolean;
  expandedSteps: Set<string>;
  setSelectedJob: (id: string | null) => void;
  setLogSearchTerm: (term: string) => void;
  toggleAutoRefresh: () => void;
  toggleStep: (stepId: string) => void;
  expandAllSteps: (stepIds: string[]) => void;
  collapseAllSteps: () => void;
}

export const useActionsUI = create<ActionsUIState>((set) => ({
  selectedJobId: null,
  logSearchTerm: "",
  autoRefresh: true,
  expandedSteps: new Set<string>(),
  setSelectedJob: (id) => set({ selectedJobId: id }),
  setLogSearchTerm: (term) => set({ logSearchTerm: term }),
  toggleAutoRefresh: () => set((s) => ({ autoRefresh: !s.autoRefresh })),
  toggleStep: (stepId) =>
    set((s) => {
      const next = new Set(s.expandedSteps);
      next.has(stepId) ? next.delete(stepId) : next.add(stepId);
      return { expandedSteps: next };
    }),
  expandAllSteps: (stepIds) => set({ expandedSteps: new Set(stepIds) }),
  collapseAllSteps: () => set({ expandedSteps: new Set() }),
}));
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/stores/actions-ui.ts
git commit -m "feat: add Zustand store for Actions UI state"
```

### Task 10: Add Actions tab to viewer layout

Modify `src/app/(viewer)/[owner]/[repo]/layout.tsx` — add an Actions tab to the `tabs` array:

```typescript
// Add to imports:
import { Play } from "lucide-react";

// Add to tabs array after Pull Requests:
{
  href: `/${owner}/${repo}/actions`,
  label: "Actions",
  icon: <Play className="w-4 h-4" />,
  match: "actions",
},
```

- [ ] **Step 1: Read the layout file, find the tabs array, add the Actions tab**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/layout.tsx
git commit -m "feat: add Actions tab to viewer layout"
```

---

## Chunk 3: Shared Components + Pages (Workflow List, Run Detail, Log Viewer)

### Task 11: Run status badge component

Create `src/components/actions/run-status-badge.tsx`:

```typescript
"use client";
import { CheckCircle, XCircle, Clock, Loader2, Ban, AlertTriangle } from "lucide-react";

const STATUS_CONFIG: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  completed: { icon: <CheckCircle className="w-4 h-4" />, color: "text-green-400", label: "Success" },
  success: { icon: <CheckCircle className="w-4 h-4" />, color: "text-green-400", label: "Success" },
  failure: { icon: <XCircle className="w-4 h-4" />, color: "text-red-400", label: "Failed" },
  cancelled: { icon: <Ban className="w-4 h-4" />, color: "text-gray-400", label: "Cancelled" },
  skipped: { icon: <Ban className="w-4 h-4" />, color: "text-gray-500", label: "Skipped" },
  in_progress: { icon: <Loader2 className="w-4 h-4 animate-spin" />, color: "text-yellow-400", label: "Running" },
  queued: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Queued" },
  waiting: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Waiting" },
  pending: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Pending" },
  action_required: { icon: <AlertTriangle className="w-4 h-4" />, color: "text-orange-400", label: "Action Required" },
  timed_out: { icon: <XCircle className="w-4 h-4" />, color: "text-red-400", label: "Timed Out" },
  stale: { icon: <AlertTriangle className="w-4 h-4" />, color: "text-gray-400", label: "Stale" },
};

export function RunStatusBadge({ status, conclusion }: { status: string; conclusion?: string | null }) {
  const key = conclusion || status;
  const config = STATUS_CONFIG[key] || STATUS_CONFIG.pending;

  return (
    <span className={`inline-flex items-center gap-1.5 ${config.color}`}>
      {config.icon}
      <span className="text-sm">{config.label}</span>
    </span>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/actions/run-status-badge.tsx
git commit -m "feat: add RunStatusBadge component"
```

### Task 12: Workflow list + Run list components

Create `src/components/actions/workflow-list.tsx`:

```typescript
"use client";
import Link from "next/link";
import { useWorkflows } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";

export function WorkflowList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useWorkflows(owner, repo);

  if (isLoading) return <div className="p-4 text-gray-400">Loading workflows...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load workflows</div>;

  const workflows = data?.workflows || [];

  return (
    <div className="divide-y divide-gray-800">
      {workflows.map((wf: { id: number; name: string; state: string; path: string }) => (
        <Link
          key={wf.id}
          href={`/${owner}/${repo}/actions/workflows/${wf.id}`}
          className="flex items-center justify-between px-4 py-3 hover:bg-gray-800/50"
        >
          <div>
            <div className="text-white font-medium">{wf.name}</div>
            <div className="text-sm text-gray-500">{wf.path}</div>
          </div>
          <span className={`text-sm ${wf.state === "active" ? "text-green-400" : "text-gray-500"}`}>
            {wf.state}
          </span>
        </Link>
      ))}
      {workflows.length === 0 && (
        <div className="p-8 text-center text-gray-500">No workflows found</div>
      )}
    </div>
  );
}
```

Create `src/components/actions/run-list.tsx`:

```typescript
"use client";
import Link from "next/link";
import { useWorkflowRuns } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";

interface RunListProps {
  owner: string;
  repo: string;
  workflowId?: string;
}

export function RunList({ owner, repo, workflowId }: RunListProps) {
  const { data, isLoading, error } = useWorkflowRuns(owner, repo, { workflowId });

  if (isLoading) return <div className="p-4 text-gray-400">Loading runs...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load runs</div>;

  const runs = data?.workflow_runs || [];

  return (
    <div className="divide-y divide-gray-800">
      {runs.map((run: {
        id: number; name: string; status: string; conclusion: string | null;
        head_branch: string; event: string; created_at: string;
        run_number: number; actor: { login: string; avatar_url: string };
        head_commit?: { message: string };
      }) => (
        <Link
          key={run.id}
          href={`/${owner}/${repo}/actions/runs/${run.id}`}
          className="flex items-center gap-4 px-4 py-3 hover:bg-gray-800/50"
        >
          <RunStatusBadge status={run.status} conclusion={run.conclusion} />
          <div className="flex-1 min-w-0">
            <div className="text-white truncate">
              {run.head_commit?.message?.split("\n")[0] || run.name}
            </div>
            <div className="text-sm text-gray-500">
              #{run.run_number} · {run.event} · {run.head_branch} · {run.actor.login}
            </div>
          </div>
          <div className="text-sm text-gray-500 whitespace-nowrap">
            {new Date(run.created_at).toLocaleDateString()}
          </div>
        </Link>
      ))}
      {runs.length === 0 && (
        <div className="p-8 text-center text-gray-500">No workflow runs found</div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/components/actions/workflow-list.tsx src/components/actions/run-list.tsx
git commit -m "feat: add WorkflowList and RunList components"
```

### Task 13: Run detail + Job detail components

Create `src/components/actions/run-detail.tsx`:

```typescript
"use client";
import Link from "next/link";
import { useRun, useRunJobs, useRerunWorkflow } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";

export function RunDetail({ owner, repo, runId }: { owner: string; repo: string; runId: string }) {
  const { data: run, isLoading: runLoading } = useRun(owner, repo, runId);
  const { data: jobsData, isLoading: jobsLoading } = useRunJobs(owner, repo, runId);
  const rerun = useRerunWorkflow(owner, repo);

  if (runLoading || jobsLoading) return <div className="p-4 text-gray-400">Loading run...</div>;
  if (!run) return <div className="p-4 text-red-400">Run not found</div>;

  const jobs = jobsData?.jobs || [];

  // Group jobs by dependency level for DAG visualization
  const jobMap = new Map(jobs.map((j: { id: number; name: string }) => [j.name, j]));

  function formatDuration(start: string, end: string | null) {
    if (!end) return "running...";
    const ms = new Date(end).getTime() - new Date(start).getTime();
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  return (
    <div>
      {/* Header */}
      <div className="border-b border-gray-800 p-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl text-white font-semibold">
            {run.head_commit?.message?.split("\n")[0] || run.name}
          </h2>
          <div className="flex gap-2">
            <button
              onClick={() => rerun.mutate({ runId })}
              disabled={rerun.isPending}
              className="px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 text-white rounded-md disabled:opacity-50"
            >
              Re-run all
            </button>
            {run.conclusion === "failure" && (
              <button
                onClick={() => rerun.mutate({ runId, action: "rerun-failed" })}
                disabled={rerun.isPending}
                className="px-3 py-1.5 text-sm bg-orange-700 hover:bg-orange-600 text-white rounded-md disabled:opacity-50"
              >
                Re-run failed
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-400">
          <RunStatusBadge status={run.status} conclusion={run.conclusion} />
          <span>#{run.run_number}</span>
          <span>{run.event}</span>
          <span>{run.head_branch}</span>
          <span>{run.actor?.login}</span>
          {run.run_started_at && (
            <span>{formatDuration(run.run_started_at, run.updated_at)}</span>
          )}
        </div>
      </div>

      {/* Jobs DAG */}
      <div className="p-4">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Jobs</h3>
        <div className="space-y-2">
          {jobs.map((job: {
            id: number; name: string; status: string; conclusion: string | null;
            started_at: string; completed_at: string | null;
            steps?: { name: string; status: string; conclusion: string | null; number: number }[];
          }) => (
            <Link
              key={job.id}
              href={`/${owner}/${repo}/actions/runs/${runId}/jobs/${job.id}`}
              className="flex items-center gap-3 p-3 bg-gray-800/50 rounded-lg hover:bg-gray-800"
            >
              <RunStatusBadge status={job.status} conclusion={job.conclusion} />
              <span className="text-white flex-1">{job.name}</span>
              {job.started_at && (
                <span className="text-sm text-gray-500">
                  {formatDuration(job.started_at, job.completed_at)}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
```

Create `src/components/actions/job-detail.tsx`:

```typescript
"use client";
import { useRunJobs } from "@/hooks/use-actions";
import { RunStatusBadge } from "./run-status-badge";
import { LogViewer } from "./log-viewer";
import { useActionsUI } from "@/stores/actions-ui";

export function JobDetail({
  owner, repo, runId, jobId,
}: {
  owner: string; repo: string; runId: string; jobId: string;
}) {
  const { data: jobsData, isLoading } = useRunJobs(owner, repo, runId);
  const { expandedSteps, toggleStep, expandAllSteps, collapseAllSteps } = useActionsUI();

  if (isLoading) return <div className="p-4 text-gray-400">Loading job...</div>;

  const job = jobsData?.jobs?.find((j: { id: number }) => j.id === parseInt(jobId));
  if (!job) return <div className="p-4 text-red-400">Job not found</div>;

  const steps = job.steps || [];

  return (
    <div>
      {/* Job Header */}
      <div className="border-b border-gray-800 p-4">
        <div className="flex items-center gap-3 mb-2">
          <RunStatusBadge status={job.status} conclusion={job.conclusion} />
          <h2 className="text-xl text-white font-semibold">{job.name}</h2>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => expandAllSteps(steps.map((s: { number: number }) => s.number.toString()))}
            className="text-xs text-gray-400 hover:text-white"
          >
            Expand all
          </button>
          <button onClick={collapseAllSteps} className="text-xs text-gray-400 hover:text-white">
            Collapse all
          </button>
        </div>
      </div>

      {/* Steps */}
      <div className="divide-y divide-gray-800">
        {steps.map((step: {
          name: string; status: string; conclusion: string | null; number: number;
          started_at: string | null; completed_at: string | null;
        }) => (
          <div key={step.number}>
            <button
              onClick={() => toggleStep(step.number.toString())}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-gray-800/50 text-left"
            >
              <RunStatusBadge status={step.status} conclusion={step.conclusion} />
              <span className="text-white flex-1">{step.name}</span>
              <span className="text-xs text-gray-500">Step {step.number}</span>
            </button>
          </div>
        ))}
      </div>

      {/* Log Viewer */}
      <div className="border-t border-gray-800">
        <LogViewer owner={owner} repo={repo} jobId={jobId} />
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/components/actions/run-detail.tsx src/components/actions/job-detail.tsx
git commit -m "feat: add RunDetail and JobDetail components"
```

### Task 14: Log viewer component

Create `src/components/actions/log-viewer.tsx`:

```typescript
"use client";
import { useState, useMemo } from "react";
import { useJobLogs } from "@/hooks/use-actions";
import { useActionsUI } from "@/stores/actions-ui";
import AnsiToHtml from "ansi-to-html";

const ansiConverter = new AnsiToHtml({ fg: "#d4d4d4", bg: "transparent", newline: true });

export function LogViewer({ owner, repo, jobId }: { owner: string; repo: string; jobId: string }) {
  const [showFull, setShowFull] = useState(false);
  const { logSearchTerm, setLogSearchTerm, autoRefresh, toggleAutoRefresh } = useActionsUI();

  const { data, isLoading, refetch } = useJobLogs(
    owner, repo, jobId, showFull ? undefined : 500
  );

  const filteredContent = useMemo(() => {
    if (!data?.content) return "";
    if (!logSearchTerm) return data.content;
    return data.content
      .split("\n")
      .filter((line: string) => line.toLowerCase().includes(logSearchTerm.toLowerCase()))
      .join("\n");
  }, [data?.content, logSearchTerm]);

  const htmlContent = useMemo(() => {
    try {
      return ansiConverter.toHtml(filteredContent);
    } catch {
      return filteredContent;
    }
  }, [filteredContent]);

  if (isLoading) return <div className="p-4 text-gray-400">Loading logs...</div>;
  if (!data) return <div className="p-4 text-gray-500">No logs available</div>;

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-gray-800 bg-gray-900/50">
        {!showFull && data.totalLines > 500 && (
          <button
            onClick={() => setShowFull(true)}
            className="text-sm text-blue-400 hover:text-blue-300"
          >
            Load full log ({data.totalLines} lines)
          </button>
        )}
        <input
          type="text"
          value={logSearchTerm}
          onChange={(e) => setLogSearchTerm(e.target.value)}
          placeholder="Search logs..."
          className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white"
        />
        <label className="flex items-center gap-1.5 text-sm text-gray-400">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={toggleAutoRefresh}
            className="rounded bg-gray-800 border-gray-600"
          />
          Auto-refresh
        </label>
        <button
          onClick={() => refetch()}
          className="text-sm text-gray-400 hover:text-white"
        >
          Refresh
        </button>
      </div>

      {/* Log Content */}
      <div className="overflow-auto max-h-[600px] p-4">
        <pre
          className="text-sm font-mono text-gray-300 whitespace-pre-wrap break-words"
          dangerouslySetInnerHTML={{ __html: htmlContent }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/components/actions/log-viewer.tsx
git commit -m "feat: add LogViewer component with ANSI rendering and search"
```

### Task 15: Artifact list component

Create `src/components/actions/artifact-list.tsx`:

```typescript
"use client";
import { useArtifacts } from "@/hooks/use-actions";
import { Download } from "lucide-react";

export function ArtifactList({ owner, repo, runId }: { owner: string; repo: string; runId: string }) {
  const { data, isLoading } = useArtifacts(owner, repo, runId);

  if (isLoading) return <div className="p-4 text-gray-400">Loading artifacts...</div>;

  const artifacts = data?.artifacts || [];
  if (artifacts.length === 0) return null;

  return (
    <div className="border-t border-gray-800 p-4">
      <h3 className="text-sm font-medium text-gray-400 mb-3">Artifacts</h3>
      <div className="space-y-2">
        {artifacts.map((a: {
          id: number; name: string; size_in_bytes: number; expired: boolean;
          created_at: string;
        }) => (
          <div key={a.id} className="flex items-center justify-between p-3 bg-gray-800/50 rounded-lg">
            <div>
              <div className="text-white">{a.name}</div>
              <div className="text-sm text-gray-500">
                {(a.size_in_bytes / 1024 / 1024).toFixed(1)} MB
                {a.expired && " · Expired"}
              </div>
            </div>
            {!a.expired && (
              <a
                href={`/api/github/actions/artifacts/${a.id}?owner=${owner}&repo=${repo}`}
                className="text-blue-400 hover:text-blue-300"
              >
                <Download className="w-4 h-4" />
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/actions/artifact-list.tsx
git commit -m "feat: add ArtifactList component"
```

### Task 16: Actions pages (main + workflow + run detail + job detail)

Create `src/app/(viewer)/[owner]/[repo]/actions/page.tsx`:

```typescript
"use client";
import { use } from "react";
import { WorkflowList } from "@/components/actions/workflow-list";
import { RunList } from "@/components/actions/run-list";

export default function ActionsPage({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Actions</h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
        <div className="lg:col-span-1 border-r border-gray-800">
          <div className="p-3 text-sm font-medium text-gray-400 border-b border-gray-800">Workflows</div>
          <WorkflowList owner={owner} repo={repo} />
        </div>
        <div className="lg:col-span-2">
          <div className="p-3 text-sm font-medium text-gray-400 border-b border-gray-800">Recent Runs</div>
          <RunList owner={owner} repo={repo} />
        </div>
      </div>
    </div>
  );
}
```

Create `src/app/(viewer)/[owner]/[repo]/actions/workflows/[workflowId]/page.tsx`:

```typescript
"use client";
import { use } from "react";
import { RunList } from "@/components/actions/run-list";

export default function WorkflowRunsPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; workflowId: string }>;
}) {
  const { owner, repo, workflowId } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Workflow Runs</h2>
      </div>
      <RunList owner={owner} repo={repo} workflowId={workflowId} />
    </div>
  );
}
```

Create `src/app/(viewer)/[owner]/[repo]/actions/runs/[runId]/page.tsx`:

```typescript
"use client";
import { use } from "react";
import { RunDetail } from "@/components/actions/run-detail";
import { ArtifactList } from "@/components/actions/artifact-list";

export default function RunDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; runId: string }>;
}) {
  const { owner, repo, runId } = use(params);
  return (
    <div>
      <RunDetail owner={owner} repo={repo} runId={runId} />
      <ArtifactList owner={owner} repo={repo} runId={runId} />
    </div>
  );
}
```

Create `src/app/(viewer)/[owner]/[repo]/actions/runs/[runId]/jobs/[jobId]/page.tsx`:

```typescript
"use client";
import { use } from "react";
import { JobDetail } from "@/components/actions/job-detail";

export default function JobDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; runId: string; jobId: string }>;
}) {
  const { owner, repo, runId, jobId } = use(params);
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
```

- [ ] **Step 1: Create all four page files**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/actions/
git commit -m "feat: add Actions pages (main, workflow runs, run detail, job detail)"
```

---

## Chunk 4: Settings Components + Dispatch + Build Verification

### Task 17: Dispatch dialog component

Create `src/components/actions/dispatch-dialog.tsx`:

```typescript
"use client";
import { useState, useEffect } from "react";
import { useWorkflows, useDispatchWorkflow } from "@/hooks/use-actions";
import YAML from "yaml";

interface WorkflowInput {
  name: string;
  description?: string;
  required?: boolean;
  default?: string;
  type?: string;
  options?: string[];
}

export function DispatchDialog({ owner, repo, onClose }: { owner: string; repo: string; onClose: () => void }) {
  const { data: workflowsData } = useWorkflows(owner, repo);
  const dispatch = useDispatchWorkflow(owner, repo);
  const [selectedWorkflow, setSelectedWorkflow] = useState("");
  const [ref, setRef] = useState("main");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [workflowInputs, setWorkflowInputs] = useState<WorkflowInput[]>([]);

  const workflows = workflowsData?.workflows || [];

  // Parse workflow YAML for dispatch inputs when workflow changes
  useEffect(() => {
    if (!selectedWorkflow) { setWorkflowInputs([]); return; }
    const wf = workflows.find((w: { id: number }) => w.id === parseInt(selectedWorkflow));
    if (!wf) return;

    // Fetch workflow file content to parse inputs
    fetch(`/api/github/content?owner=${owner}&repo=${repo}&path=${encodeURIComponent(wf.path)}`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (!data?.content) return;
        try {
          const content = atob(data.content);
          const parsed = YAML.parse(content);
          const dispatchInputs = parsed?.on?.workflow_dispatch?.inputs || {};
          const inputList: WorkflowInput[] = Object.entries(dispatchInputs).map(
            ([name, config]: [string, unknown]) => ({
              name,
              ...(config as Record<string, unknown>),
            })
          );
          setWorkflowInputs(inputList);
          // Set defaults
          const defaults: Record<string, string> = {};
          inputList.forEach(i => { if (i.default) defaults[i.name] = i.default; });
          setInputs(defaults);
        } catch { setWorkflowInputs([]); }
      })
      .catch(() => setWorkflowInputs([]));
  }, [selectedWorkflow, owner, repo, workflows]);

  const handleSubmit = () => {
    dispatch.mutate(
      { workflow_id: selectedWorkflow, ref, inputs },
      { onSuccess: onClose }
    );
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-900 border border-gray-700 rounded-lg p-6 w-full max-w-md">
        <h3 className="text-lg font-semibold text-white mb-4">Run Workflow</h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-300 mb-1">Workflow</label>
            <select
              value={selectedWorkflow}
              onChange={(e) => setSelectedWorkflow(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
            >
              <option value="">Select workflow...</option>
              {workflows.map((wf: { id: number; name: string }) => (
                <option key={wf.id} value={wf.id}>{wf.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-1">Branch</label>
            <input
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
            />
          </div>

          {workflowInputs.map(input => (
            <div key={input.name}>
              <label className="block text-sm text-gray-300 mb-1">
                {input.name} {input.required && <span className="text-red-400">*</span>}
              </label>
              {input.description && (
                <p className="text-xs text-gray-500 mb-1">{input.description}</p>
              )}
              {input.type === "choice" && input.options ? (
                <select
                  value={inputs[input.name] || ""}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                >
                  {input.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : input.type === "boolean" ? (
                <input
                  type="checkbox"
                  checked={inputs[input.name] === "true"}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.checked.toString() })}
                  className="rounded bg-gray-800 border-gray-600"
                />
              ) : (
                <input
                  value={inputs[input.name] || ""}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-gray-400 hover:text-white">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!selectedWorkflow || !ref || dispatch.isPending}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md disabled:opacity-50"
          >
            {dispatch.isPending ? "Dispatching..." : "Run workflow"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/components/actions/dispatch-dialog.tsx
git commit -m "feat: add DispatchDialog with YAML input parsing"
```

### Task 18: Secrets + Variables manager components

Create `src/components/actions/secrets-manager.tsx`:

```typescript
"use client";
import { useState } from "react";
import { useSecrets, useCreateSecret, useDeleteSecret } from "@/hooks/use-actions";
import { Trash2, Plus, Eye, EyeOff } from "lucide-react";

export function SecretsManager({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useSecrets(owner, repo);
  const createSecret = useCreateSecret(owner, repo);
  const deleteSecret = useDeleteSecret(owner, repo);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");

  const secrets = data?.secrets || [];

  const handleCreate = () => {
    createSecret.mutate({ name, value }, {
      onSuccess: () => { setName(""); setValue(""); setShowForm(false); },
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Repository Secrets</h3>
        <button onClick={() => setShowForm(!showForm)} className="text-sm text-blue-400 hover:text-blue-300">
          <Plus className="w-4 h-4 inline mr-1" />New secret
        </button>
      </div>
      {showForm && (
        <div className="p-4 bg-gray-800/30 border-b border-gray-800 space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="SECRET_NAME"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Secret value"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <button onClick={handleCreate} disabled={!name || !value || createSecret.isPending}
            className="px-3 py-1.5 bg-green-600 text-white rounded text-sm disabled:opacity-50">
            {createSecret.isPending ? "Saving..." : "Add secret"}
          </button>
        </div>
      )}
      {isLoading ? <div className="p-4 text-gray-400">Loading...</div> : (
        <div className="divide-y divide-gray-800">
          {secrets.map((s: { name: string; updated_at: string }) => (
            <div key={s.name} className="flex items-center justify-between px-4 py-3">
              <div>
                <span className="text-white font-mono text-sm">{s.name}</span>
                <span className="text-xs text-gray-500 ml-2">Updated {new Date(s.updated_at).toLocaleDateString()}</span>
              </div>
              <button onClick={() => deleteSecret.mutate(s.name)}
                className="text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          {secrets.length === 0 && <div className="p-4 text-gray-500 text-sm">No secrets configured</div>}
        </div>
      )}
    </div>
  );
}
```

Create `src/components/actions/variables-manager.tsx`:

```typescript
"use client";
import { useState } from "react";
import { useVariables, useCreateVariable, useUpdateVariable, useDeleteVariable } from "@/hooks/use-actions";
import { Trash2, Plus, Pencil } from "lucide-react";

export function VariablesManager({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useVariables(owner, repo);
  const createVariable = useCreateVariable(owner, repo);
  const updateVariable = useUpdateVariable(owner, repo);
  const deleteVariable = useDeleteVariable(owner, repo);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const variables = data?.variables || [];

  const handleCreate = () => {
    createVariable.mutate({ name, value }, {
      onSuccess: () => { setName(""); setValue(""); setShowForm(false); },
    });
  };

  const handleUpdate = (varName: string) => {
    updateVariable.mutate({ name: varName, value: editValue }, {
      onSuccess: () => setEditingName(null),
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Repository Variables</h3>
        <button onClick={() => setShowForm(!showForm)} className="text-sm text-blue-400 hover:text-blue-300">
          <Plus className="w-4 h-4 inline mr-1" />New variable
        </button>
      </div>
      {showForm && (
        <div className="p-4 bg-gray-800/30 border-b border-gray-800 space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="VARIABLE_NAME"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Variable value"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <button onClick={handleCreate} disabled={!name || createVariable.isPending}
            className="px-3 py-1.5 bg-green-600 text-white rounded text-sm disabled:opacity-50">
            {createVariable.isPending ? "Saving..." : "Add variable"}
          </button>
        </div>
      )}
      {isLoading ? <div className="p-4 text-gray-400">Loading...</div> : (
        <div className="divide-y divide-gray-800">
          {variables.map((v: { name: string; value: string; updated_at: string }) => (
            <div key={v.name} className="flex items-center justify-between px-4 py-3">
              <div className="flex-1">
                <span className="text-white font-mono text-sm">{v.name}</span>
                {editingName === v.name ? (
                  <div className="flex gap-2 mt-1">
                    <input value={editValue} onChange={(e) => setEditValue(e.target.value)}
                      className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white" />
                    <button onClick={() => handleUpdate(v.name)}
                      className="text-sm text-green-400 hover:text-green-300">Save</button>
                    <button onClick={() => setEditingName(null)}
                      className="text-sm text-gray-400">Cancel</button>
                  </div>
                ) : (
                  <span className="text-sm text-gray-400 ml-2">{v.value}</span>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setEditingName(v.name); setEditValue(v.value); }}
                  className="text-gray-500 hover:text-blue-400"><Pencil className="w-4 h-4" /></button>
                <button onClick={() => deleteVariable.mutate(v.name)}
                  className="text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
          {variables.length === 0 && <div className="p-4 text-gray-500 text-sm">No variables configured</div>}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Commit**

```bash
git add src/components/actions/secrets-manager.tsx src/components/actions/variables-manager.tsx
git commit -m "feat: add SecretsManager and VariablesManager components"
```

### Task 19: Environments + Runners components

Create `src/components/actions/environments-list.tsx`:

```typescript
"use client";
import { useEnvironments } from "@/hooks/use-actions";
import { Shield } from "lucide-react";

export function EnvironmentsList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useEnvironments(owner, repo);
  if (isLoading) return <div className="p-4 text-gray-400">Loading...</div>;

  const environments = data?.environments || [];

  return (
    <div>
      <div className="p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Environments</h3>
      </div>
      <div className="divide-y divide-gray-800">
        {environments.map((env: {
          id: number; name: string; protection_rules?: { type: string }[];
        }) => (
          <div key={env.id} className="flex items-center gap-3 px-4 py-3">
            <Shield className="w-4 h-4 text-green-400" />
            <div>
              <div className="text-white">{env.name}</div>
              {env.protection_rules && env.protection_rules.length > 0 && (
                <div className="text-xs text-gray-500">
                  {env.protection_rules.length} protection rule(s)
                </div>
              )}
            </div>
          </div>
        ))}
        {environments.length === 0 && (
          <div className="p-4 text-gray-500 text-sm">No environments configured</div>
        )}
      </div>
    </div>
  );
}
```

Create `src/components/actions/runners-list.tsx`:

```typescript
"use client";
import { useRunners } from "@/hooks/use-actions";
import { Server } from "lucide-react";

export function RunnersList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useRunners(owner, repo);
  if (isLoading) return <div className="p-4 text-gray-400">Loading...</div>;

  const runners = data?.runners || [];

  return (
    <div>
      <div className="p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Self-hosted Runners</h3>
      </div>
      <div className="divide-y divide-gray-800">
        {runners.map((r: {
          id: number; name: string; status: string; os: string;
          labels: { name: string }[];
        }) => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-3">
            <Server className="w-4 h-4 text-gray-400" />
            <div className="flex-1">
              <div className="text-white">{r.name}</div>
              <div className="text-xs text-gray-500">
                {r.os} · {r.labels.map(l => l.name).join(", ")}
              </div>
            </div>
            <span className={`text-sm ${r.status === "online" ? "text-green-400" : "text-gray-500"}`}>
              {r.status}
            </span>
          </div>
        ))}
        {runners.length === 0 && (
          <div className="p-4 text-gray-500 text-sm">No self-hosted runners</div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create both files**
- [ ] **Step 2: Commit**

```bash
git add src/components/actions/environments-list.tsx src/components/actions/runners-list.tsx
git commit -m "feat: add EnvironmentsList and RunnersList components"
```

### Task 20: Actions settings page

Create `src/app/(viewer)/[owner]/[repo]/actions/settings/page.tsx`:

```typescript
"use client";
import { use } from "react";
import { SecretsManager } from "@/components/actions/secrets-manager";
import { VariablesManager } from "@/components/actions/variables-manager";
import { EnvironmentsList } from "@/components/actions/environments-list";
import { RunnersList } from "@/components/actions/runners-list";

export default function ActionsSettingsPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Actions Settings</h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 divide-x divide-gray-800">
        <div>
          <SecretsManager owner={owner} repo={repo} />
          <VariablesManager owner={owner} repo={repo} />
        </div>
        <div>
          <EnvironmentsList owner={owner} repo={repo} />
          <RunnersList owner={owner} repo={repo} />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/actions/settings/
git commit -m "feat: add Actions settings page (secrets, variables, environments, runners)"
```

### Task 21: Build and test verification

- [ ] **Step 1: Run all unit tests**

```bash
npm test
```

Expected: All existing tests still pass (15/15)

- [ ] **Step 2: Run full build**

```bash
npm run build
```

Expected: Build succeeds

- [ ] **Step 3: Fix any TypeScript or build errors**

- [ ] **Step 4: Commit fixes if needed**

---

## Verification Checklist

- [ ] 13 API routes created under `src/app/api/github/actions/`
- [ ] `src/hooks/use-actions.ts` has all query + mutation hooks
- [ ] `src/stores/actions-ui.ts` Zustand store exists
- [ ] Actions tab appears in viewer layout
- [ ] 5 page routes under `src/app/(viewer)/[owner]/[repo]/actions/`
- [ ] 12 components under `src/components/actions/`
- [ ] Smart polling active for in-progress runs/jobs
- [ ] `npm run build` passes
- [ ] `npm test` passes (15/15)
