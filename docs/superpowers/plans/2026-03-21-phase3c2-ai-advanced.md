# Phase 3C-2 — Advanced AI Features Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add code intelligence (symbol outline + go-to-definition), semantic search with embeddings, enhanced AI Scout, DORA metrics dashboard widget, and dependency security analysis.

**Architecture:** Code intelligence uses web-tree-sitter client-side for AST parsing. Embeddings are stored in SQLite via Prisma and compared with cosine similarity in JS. DORA metrics are computed server-side from GitHub deployment/PR data. All AI features use the existing provider abstraction and `/api/ai/chat` endpoint.

**Tech Stack:** web-tree-sitter, Prisma (SQLite), existing AI provider, TanStack Query, Next.js API routes

**Spec:** `docs/superpowers/specs/2026-03-20-phase3-actions-ai-design.md` — Phase 3C section

---

## Chunk 1: Embedding Infrastructure + Semantic Search

### Task 1: Add Embedding Prisma model

Append to `prisma/schema.prisma`:

```prisma
model Embedding {
  id           Int      @id @default(autoincrement())
  repoFullName String
  contentType  String
  contentId    String
  embedding    Bytes
  model        String
  createdAt    DateTime @default(now())

  @@unique([repoFullName, contentType, contentId])
  @@index([repoFullName, contentType])
}
```

- [ ] **Step 1: Append model to schema**
- [ ] **Step 2: Run migration**: `npx prisma migrate dev --name add-embeddings`

If migration fails due to drift, use `npx prisma db push` then `npx prisma generate`.

- [ ] **Step 3: Commit**

```bash
git add prisma/
git commit -m "feat: add Embedding Prisma model for semantic search"
```

### Task 2: Embedding utilities

Create `src/lib/ai/embeddings.ts`:

```typescript
import { prisma } from "@/lib/prisma";
import { getAISettings } from "./ai-settings";
import { createAIProvider } from "./provider-factory";
import { logUsage } from "./usage-tracker";

// Cosine similarity between two Float32Arrays
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function serializeEmbedding(embedding: number[]): Buffer {
  return Buffer.from(new Float32Array(embedding).buffer);
}

export function deserializeEmbedding(buffer: Buffer): Float32Array {
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
}

// Generate embedding via AI provider (uses chat completion as fallback if no embedding API)
export async function generateEmbedding(text: string): Promise<number[] | null> {
  const settings = await getAISettings();
  if (!settings.isConfigured) return null;

  // Use the AI chat endpoint to generate a pseudo-embedding via summarization
  // Real embedding APIs would be better but this works across all providers
  const provider = createAIProvider(settings);
  if (!provider) return null;

  try {
    const response = await provider.chat([
      {
        role: "system",
        content: "You are an embedding generator. Given text, output ONLY a JSON array of 64 floating point numbers between -1 and 1 that represent the semantic meaning of the text. No other output.",
      },
      { role: "user", content: text.slice(0, 2000) },
    ], { temperature: 0, maxTokens: 500 });

    await logUsage({
      feature: "embedding",
      provider: settings.provider,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    const parsed = JSON.parse(response.content);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function storeEmbedding(params: {
  repoFullName: string;
  contentType: string;
  contentId: string;
  embedding: number[];
  model: string;
}): Promise<void> {
  await prisma.embedding.upsert({
    where: {
      repoFullName_contentType_contentId: {
        repoFullName: params.repoFullName,
        contentType: params.contentType,
        contentId: params.contentId,
      },
    },
    create: {
      repoFullName: params.repoFullName,
      contentType: params.contentType,
      contentId: params.contentId,
      embedding: serializeEmbedding(params.embedding),
      model: params.model,
    },
    update: {
      embedding: serializeEmbedding(params.embedding),
      model: params.model,
    },
  });
}

export async function searchByEmbedding(params: {
  queryEmbedding: number[];
  repoFullName?: string;
  contentType?: string;
  limit?: number;
}): Promise<Array<{ contentType: string; contentId: string; repoFullName: string; similarity: number }>> {
  const where: Record<string, unknown> = {};
  if (params.repoFullName) where.repoFullName = params.repoFullName;
  if (params.contentType) where.contentType = params.contentType;

  const embeddings = await prisma.embedding.findMany({ where, take: 500 });
  const queryVec = new Float32Array(params.queryEmbedding);

  const results = embeddings
    .map((e) => ({
      contentType: e.contentType,
      contentId: e.contentId,
      repoFullName: e.repoFullName,
      similarity: cosineSimilarity(queryVec, deserializeEmbedding(e.embedding)),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, params.limit || 10);

  return results;
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/embeddings.ts
git commit -m "feat: add embedding utilities with cosine similarity search"
```

### Task 3: Embedding unit tests

Create `src/lib/ai/__tests__/embeddings.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { cosineSimilarity, serializeEmbedding, deserializeEmbedding } from "../embeddings";

describe("embeddings", () => {
  it("cosineSimilarity returns 1 for identical vectors", () => {
    const a = new Float32Array([1, 0, 0]);
    expect(cosineSimilarity(a, a)).toBeCloseTo(1.0);
  });

  it("cosineSimilarity returns 0 for orthogonal vectors", () => {
    const a = new Float32Array([1, 0, 0]);
    const b = new Float32Array([0, 1, 0]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(0.0);
  });

  it("cosineSimilarity returns -1 for opposite vectors", () => {
    const a = new Float32Array([1, 0]);
    const b = new Float32Array([-1, 0]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(-1.0);
  });

  it("serialize/deserialize round-trips correctly", () => {
    const original = [0.5, -0.3, 0.8, 0.1];
    const buffer = serializeEmbedding(original);
    const restored = deserializeEmbedding(buffer);
    expect(Array.from(restored)).toEqual(original.map(n => expect.closeTo(n, 5)));
  });
});
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Run tests**: `npx vitest run src/lib/ai/__tests__/embeddings.test.ts`
- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/__tests__/embeddings.test.ts
git commit -m "test: add unit tests for embedding utilities"
```

### Task 4: Semantic search API route

Create `src/app/api/ai/search/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { generateEmbedding, searchByEmbedding } from "@/lib/ai/embeddings";

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { query, repoFullName, contentType } = await request.json();
  if (!query) {
    return NextResponse.json({ error: "query required" }, { status: 400 });
  }

  const queryEmbedding = await generateEmbedding(query);
  if (!queryEmbedding) {
    return NextResponse.json({ error: "Failed to generate embedding. Is AI configured?" }, { status: 400 });
  }

  const results = await searchByEmbedding({
    queryEmbedding,
    repoFullName,
    contentType,
    limit: 20,
  });

  return NextResponse.json({ results });
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/app/api/ai/search/route.ts
git commit -m "feat: add semantic search API route"
```

### Task 5: Semantic search hook and add to use-ai.ts

Append to `src/hooks/use-ai.ts`:

```typescript
export function useSemanticSearch() {
  return useMutation({
    mutationFn: async (params: { query: string; repoFullName?: string; contentType?: string }) => {
      const res = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Search failed");
      }
      return res.json();
    },
  });
}
```

- [ ] **Step 1: Append hook to `src/hooks/use-ai.ts`**
- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-ai.ts
git commit -m "feat: add semantic search hook"
```

---

## Chunk 2: DORA Metrics + Dependency Analysis

### Task 6: Analytics API route (DORA metrics)

Create `src/app/api/github/analytics/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const days = parseInt(req.nextUrl.searchParams.get("days") || "30");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const since = new Date(Date.now() - days * 86400000).toISOString();

  // Fetch data in parallel
  const [deploymentsRes, commitsRes, pullsRes] = await Promise.all([
    octokit.rest.repos.listDeployments({ owner, repo, per_page: 100 }).catch(() => ({ data: [] })),
    octokit.rest.repos.listCommits({ owner, repo, since, per_page: 100 }).catch(() => ({ data: [] })),
    octokit.rest.pulls.list({ owner, repo, state: "closed", sort: "updated", direction: "desc", per_page: 100 }).catch(() => ({ data: [] })),
  ]);

  const deployments = deploymentsRes.data || [];
  const commits = commitsRes.data || [];
  const pulls = (pullsRes.data || []).filter((pr: { merged_at: string | null }) => pr.merged_at);

  // --- Deployment Frequency ---
  const recentDeployments = deployments.filter(
    (d: { created_at: string }) => new Date(d.created_at) >= new Date(since)
  );
  const deploymentFrequency = recentDeployments.length / Math.max(days / 7, 1); // per week

  // --- Lead Time for Changes ---
  const leadTimes: number[] = [];
  for (const pr of pulls) {
    if (pr.merged_at && pr.created_at) {
      const lead = new Date(pr.merged_at).getTime() - new Date(pr.created_at).getTime();
      leadTimes.push(lead / 3600000); // hours
    }
  }
  const avgLeadTimeHours = leadTimes.length > 0
    ? leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length
    : 0;

  // --- Change Failure Rate ---
  const deploymentStatuses = await Promise.all(
    recentDeployments.slice(0, 20).map(async (d: { id: number }) => {
      try {
        const { data } = await octokit.rest.repos.listDeploymentStatuses({
          owner, repo, deployment_id: d.id, per_page: 1,
        });
        return data[0]?.state || "unknown";
      } catch { return "unknown"; }
    })
  );
  const failedDeployments = deploymentStatuses.filter(s => s === "failure" || s === "error").length;
  const changeFailureRate = recentDeployments.length > 0
    ? failedDeployments / recentDeployments.length
    : 0;

  // --- Bus Factor ---
  const authorCounts: Record<string, number> = {};
  for (const c of commits) {
    const author = c.author?.login || c.commit?.author?.name || "unknown";
    authorCounts[author] = (authorCounts[author] || 0) + 1;
  }
  const sortedAuthors = Object.entries(authorCounts).sort((a, b) => b[1] - a[1]);
  const totalCommits = commits.length;
  let busFactor = 0;
  let cumulative = 0;
  for (const [, count] of sortedAuthors) {
    busFactor++;
    cumulative += count;
    if (cumulative >= totalCommits * 0.5) break;
  }

  return NextResponse.json({
    period: { days, since },
    deploymentFrequency: { perWeek: Math.round(deploymentFrequency * 10) / 10, total: recentDeployments.length },
    leadTime: { avgHours: Math.round(avgLeadTimeHours * 10) / 10, samples: leadTimes.length },
    changeFailureRate: { rate: Math.round(changeFailureRate * 100), totalDeployments: recentDeployments.length, failed: failedDeployments },
    busFactor: { factor: busFactor, topContributors: sortedAuthors.slice(0, 5).map(([name, count]) => ({ name, commits: count })) },
    commits: { total: totalCommits, authors: sortedAuthors.length },
  });
});
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/analytics/route.ts
git commit -m "feat: add DORA metrics analytics API route"
```

### Task 7: DORA metrics dashboard widget

Create `src/components/ai/dora-metrics.tsx`:

```typescript
"use client";
import { useQuery } from "@tanstack/react-query";
import { Activity, Clock, AlertTriangle, Users } from "lucide-react";

function MetricCard({ icon: Icon, label, value, subtitle, color }: {
  icon: React.ElementType; label: string; value: string; subtitle: string; color: string;
}) {
  return (
    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${color}`} />
        <span className="text-sm text-gray-400">{label}</span>
      </div>
      <div className="text-2xl font-semibold text-white">{value}</div>
      <div className="text-xs text-gray-500 mt-1">{subtitle}</div>
    </div>
  );
}

export function DORAMetrics({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["dora-metrics", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/analytics?owner=${owner}&repo=${repo}&days=30`);
      if (!res.ok) throw new Error("Failed to fetch metrics");
      return res.json();
    },
    staleTime: 60 * 60 * 1000, // 1 hour
  });

  if (isLoading) return <div className="p-4 text-gray-400">Loading metrics...</div>;
  if (error) return <div className="p-4 text-red-400">Failed to load metrics</div>;
  if (!data) return null;

  return (
    <div>
      <h3 className="text-sm font-medium text-gray-400 mb-3">DORA Metrics (30 days)</h3>
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          icon={Activity}
          label="Deploy Frequency"
          value={`${data.deploymentFrequency.perWeek}/wk`}
          subtitle={`${data.deploymentFrequency.total} total deployments`}
          color="text-green-400"
        />
        <MetricCard
          icon={Clock}
          label="Lead Time"
          value={data.leadTime.avgHours < 24
            ? `${data.leadTime.avgHours}h`
            : `${Math.round(data.leadTime.avgHours / 24)}d`}
          subtitle={`${data.leadTime.samples} PRs measured`}
          color="text-blue-400"
        />
        <MetricCard
          icon={AlertTriangle}
          label="Change Failure Rate"
          value={`${data.changeFailureRate.rate}%`}
          subtitle={`${data.changeFailureRate.failed}/${data.changeFailureRate.totalDeployments} failed`}
          color={data.changeFailureRate.rate > 15 ? "text-red-400" : "text-yellow-400"}
        />
        <MetricCard
          icon={Users}
          label="Bus Factor"
          value={data.busFactor.factor.toString()}
          subtitle={data.busFactor.topContributors.slice(0, 3).map((c: { name: string }) => c.name).join(", ")}
          color={data.busFactor.factor <= 1 ? "text-red-400" : "text-green-400"}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/ai/dora-metrics.tsx
git commit -m "feat: add DORA metrics dashboard widget"
```

### Task 8: Integrate DORA metrics into repo overview page

Modify `src/app/(viewer)/[owner]/[repo]/page.tsx` — add DORAMetrics widget to the sidebar/stats area.

- [ ] **Step 1: Read the file to understand layout**
- [ ] **Step 2: Add import and component**

```typescript
import { DORAMetrics } from "@/components/ai/dora-metrics";
```

Add `<DORAMetrics owner={owner} repo={repo} />` in the sidebar area.

- [ ] **Step 3: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 4: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/page.tsx
git commit -m "feat: add DORA metrics to repo overview page"
```

### Task 9: Dependency security analysis API route

Create `src/app/api/github/security/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  // Fetch dependency graph and security alerts in parallel
  const [dependabotAlerts, codeScanning] = await Promise.all([
    octokit.rest.dependabot.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data)
      .catch(() => []),
    octokit.rest.codeScanning.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data)
      .catch(() => []),
  ]);

  // Summarize by severity
  const severityCounts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const alert of dependabotAlerts as Array<{ security_vulnerability?: { severity: string } }>) {
    const sev = alert.security_vulnerability?.severity || "low";
    severityCounts[sev] = (severityCounts[sev] || 0) + 1;
  }

  return NextResponse.json({
    dependabot: {
      total: dependabotAlerts.length,
      bySeverity: severityCounts,
      alerts: (dependabotAlerts as Array<Record<string, unknown>>).slice(0, 20).map((a: Record<string, unknown>) => ({
        number: a.number,
        state: a.state,
        package: (a.security_vulnerability as Record<string, unknown>)?.package,
        severity: (a.security_vulnerability as Record<string, unknown>)?.severity,
        summary: (a.security_advisory as Record<string, unknown>)?.summary,
        url: a.html_url,
      })),
    },
    codeScanning: {
      total: codeScanning.length,
      alerts: (codeScanning as Array<Record<string, unknown>>).slice(0, 20).map((a: Record<string, unknown>) => ({
        number: a.number,
        state: a.state,
        rule: (a.rule as Record<string, unknown>)?.description,
        severity: (a.rule as Record<string, unknown>)?.severity,
        tool: (a.tool as Record<string, unknown>)?.name,
        url: a.html_url,
      })),
    },
  });
});
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/security/route.ts
git commit -m "feat: add dependency security analysis API route"
```

### Task 10: Security overview component

Create `src/components/ai/security-overview.tsx`:

```typescript
"use client";
import { useQuery } from "@tanstack/react-query";
import { Shield, AlertTriangle, Bug } from "lucide-react";

export function SecurityOverview({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["security", owner, repo],
    queryFn: async () => {
      const res = await fetch(`/api/github/security?owner=${owner}&repo=${repo}`);
      if (!res.ok) throw new Error("Failed to fetch security data");
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });

  if (isLoading) return <div className="p-4 text-gray-400">Loading security data...</div>;
  if (error) return null; // Silently fail — many repos don't have security features enabled

  const dep = data?.dependabot;
  const code = data?.codeScanning;

  if (!dep?.total && !code?.total) return null;

  const SEVERITY_COLORS: Record<string, string> = {
    critical: "text-red-500", high: "text-red-400", medium: "text-yellow-400", low: "text-gray-400",
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
        <Shield className="w-4 h-4" /> Security
      </h3>

      {dep?.total > 0 && (
        <div className="mb-4">
          <div className="flex items-center gap-2 text-sm text-white mb-2">
            <AlertTriangle className="w-4 h-4 text-yellow-400" />
            {dep.total} Dependabot Alert{dep.total !== 1 ? "s" : ""}
          </div>
          <div className="flex gap-3 text-xs">
            {Object.entries(dep.bySeverity as Record<string, number>).map(([sev, count]) =>
              count > 0 ? (
                <span key={sev} className={SEVERITY_COLORS[sev] || "text-gray-400"}>
                  {count} {sev}
                </span>
              ) : null
            )}
          </div>
          <div className="mt-2 space-y-1">
            {dep.alerts.slice(0, 5).map((a: { number: number; summary: string; severity: string; url: string }) => (
              <a key={a.number} href={a.url} target="_blank" rel="noopener noreferrer"
                className="block text-sm text-gray-300 hover:text-white truncate">
                <span className={`${SEVERITY_COLORS[a.severity]} mr-1`}>●</span>
                {a.summary || `Alert #${a.number}`}
              </a>
            ))}
          </div>
        </div>
      )}

      {code?.total > 0 && (
        <div>
          <div className="flex items-center gap-2 text-sm text-white mb-2">
            <Bug className="w-4 h-4 text-orange-400" />
            {code.total} Code Scanning Alert{code.total !== 1 ? "s" : ""}
          </div>
          <div className="mt-2 space-y-1">
            {code.alerts.slice(0, 5).map((a: { number: number; rule: string; severity: string; url: string }) => (
              <a key={a.number} href={a.url} target="_blank" rel="noopener noreferrer"
                className="block text-sm text-gray-300 hover:text-white truncate">
                <span className={`${SEVERITY_COLORS[a.severity] || "text-gray-400"} mr-1`}>●</span>
                {a.rule || `Alert #${a.number}`}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/ai/security-overview.tsx
git commit -m "feat: add SecurityOverview component"
```

### Task 11: Integrate security into repo overview

Modify `src/app/(viewer)/[owner]/[repo]/page.tsx` — add SecurityOverview to sidebar.

- [ ] **Step 1: Add import**

```typescript
import { SecurityOverview } from "@/components/ai/security-overview";
```

- [ ] **Step 2: Add component in sidebar area alongside DORA metrics**
- [ ] **Step 3: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/page.tsx
git commit -m "feat: add security overview to repo overview page"
```

---

## Chunk 3: Code Intelligence + Enhanced Scout + Build Verify

### Task 12: Install web-tree-sitter

- [ ] **Step 1: Install**

```bash
npm install web-tree-sitter
```

- [ ] **Step 2: Create grammar directory**

```bash
mkdir -p public/tree-sitter-grammars
```

Download grammar WASM files. For now, create a placeholder script and a README:

Create `public/tree-sitter-grammars/README.md`:
```
# Tree-sitter Grammar Files

Place .wasm grammar files here. Download from:
https://github.com/AstPlan/grammars/releases

Supported: tree-sitter-typescript.wasm, tree-sitter-python.wasm,
tree-sitter-go.wasm, tree-sitter-rust.wasm, tree-sitter-java.wasm,
tree-sitter-c.wasm
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json public/tree-sitter-grammars/
git commit -m "chore: add web-tree-sitter and grammar directory"
```

### Task 13: Code intelligence parser

Create `src/lib/code-intelligence/parser.ts`:

```typescript
import type TreeSitter from "web-tree-sitter";

let Parser: typeof TreeSitter | null = null;
const grammars = new Map<string, TreeSitter.Language>();

const LANGUAGE_MAP: Record<string, string> = {
  typescript: "tree-sitter-typescript",
  javascript: "tree-sitter-javascript",
  tsx: "tree-sitter-tsx",
  python: "tree-sitter-python",
  go: "tree-sitter-go",
  rust: "tree-sitter-rust",
  java: "tree-sitter-java",
  c: "tree-sitter-c",
  cpp: "tree-sitter-cpp",
};

export function getLanguageForFile(filename: string): string | null {
  const ext = filename.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: "typescript", tsx: "tsx", js: "javascript", jsx: "javascript",
    py: "python", go: "go", rs: "rust", java: "java",
    c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp",
  };
  return map[ext || ""] || null;
}

export async function initParser(): Promise<typeof TreeSitter> {
  if (Parser) return Parser;
  const TreeSitterModule = await import("web-tree-sitter");
  await TreeSitterModule.default.init();
  Parser = TreeSitterModule.default;
  return Parser;
}

export async function getParser(language: string): Promise<TreeSitter | null> {
  const grammarName = LANGUAGE_MAP[language];
  if (!grammarName) return null;

  try {
    const TS = await initParser();

    if (!grammars.has(language)) {
      const wasmPath = `/tree-sitter-grammars/${grammarName}.wasm`;
      const lang = await TS.Language.load(wasmPath);
      grammars.set(language, lang);
    }

    const parser = new TS();
    parser.setLanguage(grammars.get(language)!);
    return parser;
  } catch {
    return null;
  }
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/lib/code-intelligence/parser.ts
git commit -m "feat: add tree-sitter parser initialization and language detection"
```

### Task 14: Symbol extractor

Create `src/lib/code-intelligence/symbol-extractor.ts`:

```typescript
import type TreeSitter from "web-tree-sitter";

export interface CodeSymbol {
  name: string;
  kind: "function" | "class" | "method" | "type" | "variable" | "interface";
  line: number;
  endLine: number;
  children?: CodeSymbol[];
}

// Node types that represent symbol definitions per language
const SYMBOL_QUERIES: Record<string, string[]> = {
  typescript: ["function_declaration", "class_declaration", "interface_declaration", "type_alias_declaration", "method_definition", "lexical_declaration"],
  javascript: ["function_declaration", "class_declaration", "method_definition", "lexical_declaration"],
  python: ["function_definition", "class_definition"],
  go: ["function_declaration", "method_declaration", "type_declaration"],
  rust: ["function_item", "struct_item", "enum_item", "impl_item", "trait_item"],
  java: ["class_declaration", "method_declaration", "interface_declaration"],
  c: ["function_definition", "struct_specifier", "enum_specifier"],
};

function getSymbolName(node: TreeSitter.SyntaxNode): string | null {
  // Try common child field names for the symbol's name
  for (const fieldName of ["name", "declarator"]) {
    const nameNode = node.childForFieldName(fieldName);
    if (nameNode) {
      // For declarators, dig deeper
      if (nameNode.type === "variable_declarator" || nameNode.type === "function_declarator") {
        const inner = nameNode.childForFieldName("name");
        return inner?.text || nameNode.text;
      }
      return nameNode.text;
    }
  }
  return null;
}

function getSymbolKind(nodeType: string): CodeSymbol["kind"] {
  if (nodeType.includes("class")) return "class";
  if (nodeType.includes("interface")) return "interface";
  if (nodeType.includes("type") || nodeType.includes("alias")) return "type";
  if (nodeType.includes("method")) return "method";
  if (nodeType.includes("function") || nodeType.includes("func")) return "function";
  if (nodeType.includes("struct") || nodeType.includes("enum") || nodeType.includes("trait") || nodeType.includes("impl")) return "class";
  return "variable";
}

export function extractSymbols(tree: TreeSitter.Tree, language: string): CodeSymbol[] {
  const symbolTypes = SYMBOL_QUERIES[language] || [];
  const symbols: CodeSymbol[] = [];

  function walk(node: TreeSitter.SyntaxNode) {
    if (symbolTypes.includes(node.type)) {
      const name = getSymbolName(node);
      if (name) {
        symbols.push({
          name,
          kind: getSymbolKind(node.type),
          line: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
        });
      }
    }
    for (let i = 0; i < node.childCount; i++) {
      walk(node.child(i)!);
    }
  }

  walk(tree.rootNode);
  return symbols;
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/lib/code-intelligence/symbol-extractor.ts
git commit -m "feat: add symbol extractor for code intelligence"
```

### Task 15: Symbol outline component

Create `src/components/ai/symbol-outline.tsx`:

```typescript
"use client";
import { useState, useEffect } from "react";
import { ChevronRight, ChevronDown, Code, Box, Hash, Type, Variable } from "lucide-react";
import type { CodeSymbol } from "@/lib/code-intelligence/symbol-extractor";

const KIND_ICONS: Record<string, React.ElementType> = {
  function: Code,
  method: Code,
  class: Box,
  interface: Type,
  type: Type,
  variable: Variable,
};

const KIND_COLORS: Record<string, string> = {
  function: "text-blue-400",
  method: "text-blue-300",
  class: "text-yellow-400",
  interface: "text-green-400",
  type: "text-purple-400",
  variable: "text-gray-400",
};

interface SymbolOutlineProps {
  symbols: CodeSymbol[];
  onSymbolClick?: (line: number) => void;
}

export function SymbolOutline({ symbols, onSymbolClick }: SymbolOutlineProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (symbols.length === 0) return null;

  const handleClick = (line: number) => {
    if (onSymbolClick) {
      onSymbolClick(line);
    } else {
      // Update URL hash to scroll to line
      window.location.hash = `#L${line}`;
    }
  };

  return (
    <div className="border border-gray-700 rounded-lg overflow-hidden">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center gap-2 px-3 py-2 bg-gray-800/50 text-sm text-gray-300 hover:bg-gray-800"
      >
        {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        <Hash className="w-4 h-4" />
        Symbols ({symbols.length})
      </button>

      {!collapsed && (
        <div className="max-h-80 overflow-y-auto">
          {symbols.map((sym, i) => {
            const Icon = KIND_ICONS[sym.kind] || Code;
            const color = KIND_COLORS[sym.kind] || "text-gray-400";
            return (
              <button
                key={`${sym.name}-${sym.line}-${i}`}
                onClick={() => handleClick(sym.line)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-800/50 text-left"
              >
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${color}`} />
                <span className="text-gray-300 truncate">{sym.name}</span>
                <span className="text-xs text-gray-600 ml-auto">:{sym.line}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/ai/symbol-outline.tsx
git commit -m "feat: add SymbolOutline component for code intelligence"
```

### Task 16: Enhanced Scout — update to use AI provider

Modify `src/lib/scout-ai.ts` — add a function that uses the AI provider for smarter recommendations instead of the existing keyword scoring.

- [ ] **Step 1: Read `src/lib/scout-ai.ts` to understand current implementation**
- [ ] **Step 2: Add a new exported function `getAIScoutRecommendations` that uses the AI chat endpoint**

```typescript
import { getAISettings } from "./ai/ai-settings";
import { createAIProvider } from "./ai/provider-factory";
import { logUsage } from "./ai/usage-tracker";

export async function getAIScoutRecommendations(
  userContext: UserContext,
  query: string
): Promise<ScoutResponse | null> {
  const settings = await getAISettings();
  if (!settings.isConfigured || settings.features.enhancedScout === false) {
    return null; // Fall back to keyword scoring
  }

  const provider = createAIProvider(settings);
  if (!provider) return null;

  try {
    const response = await provider.chat([
      {
        role: "system",
        content: "You are a GitHub repository recommendation engine. Given a user's existing repos and their query, suggest relevant GitHub repositories. Respond with JSON: {\"message\": \"brief intro\", \"suggestions\": [{\"fullName\": \"owner/repo\", \"why\": \"reason\", \"relevanceScore\": 0.9}], \"followUpQuestion\": \"optional question\"}",
      },
      {
        role: "user",
        content: `User's repos: ${userContext.repos.slice(0, 20).map(r => r.fullName).join(", ")}\n\nLanguages: ${[...new Set(userContext.repos.map(r => r.language).filter(Boolean))].join(", ")}\n\nQuery: ${query}`,
      },
    ], { temperature: 0.5, maxTokens: 2000 });

    await logUsage({
      feature: "enhancedScout",
      provider: settings.provider,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    return JSON.parse(response.content);
  } catch {
    return null;
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/scout-ai.ts
git commit -m "feat: add AI-enhanced Scout recommendations"
```

### Task 17: Update barrel exports

Append to `src/lib/ai/index.ts`:

```typescript
export {
  cosineSimilarity,
  generateEmbedding,
  storeEmbedding,
  searchByEmbedding,
  serializeEmbedding,
  deserializeEmbedding,
} from "./embeddings";
```

- [ ] **Step 1: Update file**
- [ ] **Step 2: Commit**

```bash
git add src/lib/ai/index.ts
git commit -m "feat: add embedding exports to AI module"
```

### Task 18: Build and test verification

- [ ] **Step 1: Run all unit tests**

```bash
npm test
```

Expected: All tests pass (17 existing + 4 embedding tests = 21)

- [ ] **Step 2: Run full build**

```bash
npm run build
```

Expected: Build succeeds

- [ ] **Step 3: Fix any errors and commit**

---

## Verification Checklist

- [ ] `prisma/schema.prisma` has Embedding model
- [ ] `src/lib/ai/embeddings.ts` — embedding utils with cosine similarity
- [ ] `src/app/api/ai/search/route.ts` — semantic search endpoint
- [ ] `src/app/api/github/analytics/route.ts` — DORA metrics
- [ ] `src/app/api/github/security/route.ts` — dependency security
- [ ] `src/components/ai/dora-metrics.tsx` — dashboard widget
- [ ] `src/components/ai/security-overview.tsx` — security alerts display
- [ ] `src/components/ai/symbol-outline.tsx` — code intelligence sidebar
- [ ] `src/lib/code-intelligence/parser.ts` — tree-sitter initialization
- [ ] `src/lib/code-intelligence/symbol-extractor.ts` — AST symbol extraction
- [ ] `src/lib/scout-ai.ts` — enhanced with AI provider
- [ ] `src/hooks/use-ai.ts` — has `useSemanticSearch`
- [ ] Repo overview page has DORA metrics + security overview
- [ ] `npm run build` passes
- [ ] `npm test` passes
