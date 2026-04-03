# Phase 3C-1 — AI Features Implementation Plan (Code Intel + PR/Issue AI)

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add AI-powered features to the viewer: PR summary generation, AI code review with inline annotations, AI commit message suggestions, issue triage with label/priority/duplicate suggestions, and CI failure analysis from logs.

**Architecture:** Server-side API routes that use the AI provider abstraction from Phase 3A. Each AI feature has its own API route, a mutation hook, and a UI component that integrates into existing pages. All features are mutation-based (user-triggered, not auto-fetch) to control token costs. Usage is tracked via the existing usage tracker.

**Tech Stack:** AI provider abstraction (`src/lib/ai/`), Next.js API routes, TanStack Query mutations, existing PR/Issue/Actions components

**Spec:** `docs/superpowers/specs/2026-03-20-phase3-actions-ai-design.md` — Phase 3C section

---

## Chunk 1: AI API Routes

### Task 1: AI chat API route (shared endpoint)

Create a single AI endpoint that all features use. The route accepts a feature name and messages, routes through the provider, and logs usage.

Create `src/app/api/ai/chat/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getAISettings } from "@/lib/ai/ai-settings";
import { createAIProvider } from "@/lib/ai/provider-factory";
import { logUsage } from "@/lib/ai/usage-tracker";
import type { Message } from "@/lib/ai/types";

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { feature, messages, options } = (await request.json()) as {
    feature: string;
    messages: Message[];
    options?: { maxTokens?: number; temperature?: number };
  };

  if (!feature || !messages?.length) {
    return NextResponse.json({ error: "feature and messages required" }, { status: 400 });
  }

  const settings = await getAISettings();
  if (!settings.isConfigured) {
    return NextResponse.json({ error: "AI not configured. Set up a provider in Settings > AI." }, { status: 400 });
  }

  // Check feature toggle
  if (settings.features[feature] === false) {
    return NextResponse.json({ error: `Feature "${feature}" is disabled` }, { status: 400 });
  }

  const provider = createAIProvider(settings);
  if (!provider) {
    return NextResponse.json({ error: "Failed to initialize AI provider" }, { status: 500 });
  }

  try {
    const response = await provider.chat(messages, {
      maxTokens: options?.maxTokens ?? 4096,
      temperature: options?.temperature ?? 0.3,
    });

    await logUsage({
      feature,
      provider: settings.provider,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    return NextResponse.json({
      content: response.content,
      model: response.model,
      usage: response.usage,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI request failed" },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/ai/chat/route.ts
git commit -m "feat: add shared AI chat API route with usage tracking"
```

### Task 2: AI chat API unit test

Create `src/app/api/ai/__tests__/chat.test.ts`:

```typescript
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ accessToken: "test" }),
}));

vi.mock("@/lib/ai/ai-settings", () => ({
  getAISettings: vi.fn().mockResolvedValue({
    provider: "openai-compat",
    apiKey: "test-key",
    model: "gpt-4o-mini",
    endpointUrl: "",
    features: {},
    isConfigured: true,
  }),
}));

vi.mock("@/lib/ai/provider-factory", () => ({
  createAIProvider: vi.fn().mockReturnValue({
    chat: vi.fn().mockResolvedValue({
      content: "AI response",
      model: "gpt-4o-mini",
      usage: { inputTokens: 100, outputTokens: 50 },
    }),
  }),
}));

vi.mock("@/lib/ai/usage-tracker", () => ({
  logUsage: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from "../chat/route";
import { logUsage } from "@/lib/ai/usage-tracker";
import { NextRequest } from "next/server";

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/ai/chat", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns AI response and logs usage", async () => {
    const req = makeRequest({
      feature: "pr-summary",
      messages: [{ role: "user", content: "Summarize this PR" }],
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.content).toBe("AI response");
    expect(logUsage).toHaveBeenCalledWith(expect.objectContaining({
      feature: "pr-summary",
      inputTokens: 100,
      outputTokens: 50,
    }));
  });

  it("rejects when feature and messages missing", async () => {
    const req = makeRequest({});
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Run test**: `npx vitest run src/app/api/ai/__tests__/chat.test.ts`
- [ ] **Step 3: Commit**

```bash
git add src/app/api/ai/__tests__/chat.test.ts
git commit -m "test: add unit tests for AI chat API route"
```

---

## Chunk 2: AI Hooks + Shared Components

### Task 3: Add AI mutation hooks

Add to `src/hooks/use-ai.ts`:

```typescript
// Add these after the existing hooks:

export function useAISummary() {
  return useMutation({
    mutationFn: async (params: { feature: string; content: string; systemPrompt?: string }) => {
      const messages = [
        ...(params.systemPrompt ? [{ role: "system" as const, content: params.systemPrompt }] : []),
        { role: "user" as const, content: params.content },
      ];
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: params.feature, messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI request failed");
      }
      return res.json();
    },
  });
}

export function useAIReview() {
  return useMutation({
    mutationFn: async (params: { diff: string; filename?: string }) => {
      const messages = [
        {
          role: "system" as const,
          content: `You are a senior code reviewer. Review the following diff for bugs, security vulnerabilities, style issues, and potential improvements. For each finding, respond with JSON array of objects: [{"line": <number>, "severity": "info"|"warning"|"error", "category": "bug"|"security"|"style"|"performance", "message": "<explanation>"}]. If no issues found, return [].`,
        },
        {
          role: "user" as const,
          content: params.filename
            ? `File: ${params.filename}\n\nDiff:\n${params.diff}`
            : params.diff,
        },
      ];
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "codeReview", messages, options: { temperature: 0.2 } }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI review failed");
      }
      const data = await res.json();
      try {
        return { annotations: JSON.parse(data.content), model: data.model };
      } catch {
        return { annotations: [], model: data.model, raw: data.content };
      }
    },
  });
}

export function useAITriage() {
  return useMutation({
    mutationFn: async (params: { title: string; body: string; existingLabels: string[] }) => {
      const messages = [
        {
          role: "system" as const,
          content: `You are an issue triage assistant. Given an issue title, body, and existing repo labels, suggest: labels (from the existing list), priority (low/medium/high/critical), and potential duplicate issue numbers if you recognize the pattern. Respond with JSON: {"labels": ["label1"], "priority": "medium", "duplicates": [], "reasoning": "brief explanation"}`,
        },
        {
          role: "user" as const,
          content: `Title: ${params.title}\n\nBody:\n${params.body}\n\nExisting labels: ${params.existingLabels.join(", ")}`,
        },
      ];
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "issueTriage", messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI triage failed");
      }
      const data = await res.json();
      try {
        return { triage: JSON.parse(data.content), model: data.model };
      } catch {
        return { triage: null, model: data.model, raw: data.content };
      }
    },
  });
}

export function useAIFailureAnalysis() {
  return useMutation({
    mutationFn: async (params: { logContent: string; workflowName: string }) => {
      const messages = [
        {
          role: "system" as const,
          content: "You are a CI/CD debugging assistant. Analyze the following failed CI log and explain: 1) What failed, 2) Why it likely failed, 3) How to fix it. Be concise and actionable.",
        },
        {
          role: "user" as const,
          content: `Workflow: ${params.workflowName}\n\nLog (last 200 lines):\n${params.logContent}`,
        },
      ];
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "failureAnalysis", messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI analysis failed");
      }
      return res.json();
    },
  });
}
```

- [ ] **Step 1: Read `src/hooks/use-ai.ts` and append the new hooks**
- [ ] **Step 2: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-ai.ts
git commit -m "feat: add AI mutation hooks (summary, review, triage, failure analysis)"
```

### Task 4: AI summary button component

Create `src/components/ai/ai-summary-button.tsx`:

```typescript
"use client";
import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useAISummary } from "@/hooks/use-ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AISummaryButtonProps {
  feature: string;
  content: string;
  systemPrompt: string;
  label?: string;
}

export function AISummaryButton({ feature, content, systemPrompt, label = "Generate Summary" }: AISummaryButtonProps) {
  const [result, setResult] = useState<string | null>(null);
  const summary = useAISummary();

  const handleClick = () => {
    summary.mutate(
      { feature, content, systemPrompt },
      { onSuccess: (data) => setResult(data.content) }
    );
  };

  return (
    <div>
      <button
        onClick={handleClick}
        disabled={summary.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded-md hover:bg-purple-600/30 disabled:opacity-50"
      >
        {summary.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {summary.isPending ? "Generating..." : label}
      </button>

      {summary.isError && (
        <p className="mt-2 text-sm text-red-400">{summary.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg">
          <div className="flex items-center gap-2 text-xs text-purple-400 mb-2">
            <Sparkles className="w-3 h-3" /> AI Generated
          </div>
          <div className="prose prose-invert prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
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
git add src/components/ai/ai-summary-button.tsx
git commit -m "feat: add AISummaryButton component"
```

---

## Chunk 3: Integrating AI into Existing Pages

### Task 5: PR Summary on PR detail page

Modify `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` — add a summary button below the PR body.

- [ ] **Step 1: Read the file to find where PR body is rendered**
- [ ] **Step 2: Add import and component**

Add import at top:
```typescript
import { AISummaryButton } from "@/components/ai/ai-summary-button";
```

After the PR body markdown rendering section, add:
```tsx
<AISummaryButton
  feature="prSummary"
  content={`PR Title: ${pr.title}\n\nDescription:\n${pr.body || "No description"}\n\nFiles changed: ${files?.length || 0}\n\nDiff summary:\n${files?.map((f: { filename: string; additions: number; deletions: number }) => `${f.filename} (+${f.additions} -${f.deletions})`).join("\n") || "N/A"}`}
  systemPrompt="You are a PR reviewer. Summarize this pull request concisely: what it changes, why, and any notable design decisions. Use markdown formatting."
  label="Generate PR Summary"
/>
```

- [ ] **Step 3: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 4: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/pulls/\[number\]/page.tsx
git commit -m "feat: add AI PR summary button to PR detail page"
```

### Task 6: AI code review panel on diff viewer

Create `src/components/ai/ai-review-panel.tsx`:

```typescript
"use client";
import { useState } from "react";
import { Sparkles, Loader2, AlertTriangle, Info, XCircle } from "lucide-react";
import { useAIReview } from "@/hooks/use-ai";

interface Annotation {
  line: number;
  severity: "info" | "warning" | "error";
  category: string;
  message: string;
}

interface AIReviewPanelProps {
  filename: string;
  diff: string;
}

const SEVERITY_CONFIG = {
  info: { icon: Info, color: "text-blue-400", bg: "bg-blue-900/20 border-blue-800" },
  warning: { icon: AlertTriangle, color: "text-yellow-400", bg: "bg-yellow-900/20 border-yellow-800" },
  error: { icon: XCircle, color: "text-red-400", bg: "bg-red-900/20 border-red-800" },
};

export function AIReviewPanel({ filename, diff }: AIReviewPanelProps) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [showPanel, setShowPanel] = useState(false);
  const review = useAIReview();

  const handleReview = () => {
    review.mutate(
      { diff, filename },
      {
        onSuccess: (data) => {
          setAnnotations(data.annotations || []);
          setShowPanel(true);
        },
      }
    );
  };

  return (
    <div>
      <button
        onClick={handleReview}
        disabled={review.isPending}
        className="inline-flex items-center gap-1.5 px-2 py-1 text-xs bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded hover:bg-purple-600/30 disabled:opacity-50"
      >
        {review.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
        {review.isPending ? "Reviewing..." : "AI Review"}
      </button>

      {review.isError && (
        <p className="mt-1 text-xs text-red-400">{review.error.message}</p>
      )}

      {showPanel && annotations.length > 0 && (
        <div className="mt-2 space-y-2">
          {annotations.map((a, i) => {
            const config = SEVERITY_CONFIG[a.severity] || SEVERITY_CONFIG.info;
            const Icon = config.icon;
            return (
              <div key={i} className={`flex items-start gap-2 p-2 text-sm border rounded ${config.bg}`}>
                <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${config.color}`} />
                <div>
                  <span className="text-xs text-gray-500">Line {a.line} · {a.category}</span>
                  <p className="text-gray-300">{a.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showPanel && annotations.length === 0 && (
        <p className="mt-2 text-sm text-green-400">No issues found</p>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/ai/ai-review-panel.tsx
git commit -m "feat: add AIReviewPanel component for diff annotations"
```

### Task 7: Integrate AI review into diff viewer

Modify `src/components/pulls/pr-diff-viewer.tsx` — add an AI Review button to each file's diff header.

- [ ] **Step 1: Read the file to understand the FileDiffSection component structure**
- [ ] **Step 2: Add import**

```typescript
import { AIReviewPanel } from "@/components/ai/ai-review-panel";
```

- [ ] **Step 3: Add AIReviewPanel inside each FileDiffSection, after the diff content, passing `file.filename` and `file.patch`**
- [ ] **Step 4: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 5: Commit**

```bash
git add src/components/pulls/pr-diff-viewer.tsx
git commit -m "feat: integrate AI code review into diff viewer"
```

### Task 8: AI commit message on merge box

Modify `src/components/pulls/pr-merge-box.tsx` — add a "Suggest commit message" button.

- [ ] **Step 1: Read the file**
- [ ] **Step 2: Add import and state**

```typescript
import { AISummaryButton } from "@/components/ai/ai-summary-button";
```

Add inside the component, a button that generates a commit message. The simplest approach: add a state for `commitMessage`, render an AISummaryButton, and show the result in an editable textarea before the merge button.

Actually, use a simpler inline approach — add a button that calls `useAISummary` directly:

```typescript
import { useAISummary } from "@/hooks/use-ai";
```

Add state and handler:
```typescript
const [commitMsg, setCommitMsg] = useState("");
const aiCommitMsg = useAISummary();

const handleSuggestCommit = () => {
  aiCommitMsg.mutate({
    feature: "commitMessage",
    content: `PR #${number}: ${pr.head?.sha || ""}`,
    systemPrompt: "Generate a concise git commit message for a PR merge. Include the PR number. One line, under 72 characters. No quotes.",
  }, {
    onSuccess: (data) => setCommitMsg(data.content.trim()),
  });
};
```

Add a "Suggest message" button near the merge button and a textarea if commitMsg is set.

- [ ] **Step 3: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 4: Commit**

```bash
git add src/components/pulls/pr-merge-box.tsx
git commit -m "feat: add AI commit message suggestion to merge box"
```

### Task 9: Issue triage panel

Create `src/components/ai/ai-triage-panel.tsx`:

```typescript
"use client";
import { useState } from "react";
import { Sparkles, Loader2, Tag, AlertTriangle, Copy } from "lucide-react";
import { useAITriage } from "@/hooks/use-ai";

interface TriageResult {
  labels: string[];
  priority: string;
  duplicates: number[];
  reasoning: string;
}

interface AITriagePanelProps {
  title: string;
  body: string;
  existingLabels: string[];
}

const PRIORITY_COLORS: Record<string, string> = {
  low: "text-gray-400",
  medium: "text-yellow-400",
  high: "text-orange-400",
  critical: "text-red-400",
};

export function AITriagePanel({ title, body, existingLabels }: AITriagePanelProps) {
  const [result, setResult] = useState<TriageResult | null>(null);
  const triage = useAITriage();

  const handleTriage = () => {
    triage.mutate(
      { title, body, existingLabels },
      {
        onSuccess: (data) => {
          if (data.triage) setResult(data.triage);
        },
      }
    );
  };

  return (
    <div>
      <button
        onClick={handleTriage}
        disabled={triage.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded-md hover:bg-purple-600/30 disabled:opacity-50"
      >
        {triage.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {triage.isPending ? "Analyzing..." : "AI Triage"}
      </button>

      {triage.isError && (
        <p className="mt-2 text-sm text-red-400">{triage.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg space-y-3">
          <div className="flex items-center gap-2 text-xs text-purple-400">
            <Sparkles className="w-3 h-3" /> AI Triage Suggestion
          </div>

          {/* Priority */}
          <div>
            <span className="text-xs text-gray-500">Priority: </span>
            <span className={`text-sm font-medium ${PRIORITY_COLORS[result.priority] || "text-gray-300"}`}>
              {result.priority}
            </span>
          </div>

          {/* Labels */}
          {result.labels.length > 0 && (
            <div>
              <span className="text-xs text-gray-500">Suggested labels: </span>
              <div className="flex flex-wrap gap-1 mt-1">
                {result.labels.map((label) => (
                  <span key={label} className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-gray-700 text-gray-300 rounded-full">
                    <Tag className="w-3 h-3" /> {label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Duplicates */}
          {result.duplicates.length > 0 && (
            <div>
              <span className="text-xs text-gray-500">Potential duplicates: </span>
              {result.duplicates.map((n) => (
                <span key={n} className="text-sm text-blue-400 mr-2">#{n}</span>
              ))}
            </div>
          )}

          {/* Reasoning */}
          <p className="text-sm text-gray-400">{result.reasoning}</p>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Create file**
- [ ] **Step 2: Commit**

```bash
git add src/components/ai/ai-triage-panel.tsx
git commit -m "feat: add AITriagePanel component for issue triage"
```

### Task 10: Integrate triage into issue detail page

Modify `src/app/(viewer)/[owner]/[repo]/issues/[number]/page.tsx` — add AI triage button in the sidebar.

- [ ] **Step 1: Read the file to find the sidebar section**
- [ ] **Step 2: Add import**

```typescript
import { AITriagePanel } from "@/components/ai/ai-triage-panel";
```

- [ ] **Step 3: Add AITriagePanel in the sidebar, passing issue title, body, and existing label names**
- [ ] **Step 4: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 5: Commit**

```bash
git add src/app/\(viewer\)/\[owner\]/\[repo\]/issues/\[number\]/page.tsx
git commit -m "feat: add AI triage to issue detail sidebar"
```

### Task 11: AI failure analysis on Actions run detail

Create `src/components/ai/ai-failure-analysis.tsx`:

```typescript
"use client";
import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useAIFailureAnalysis } from "@/hooks/use-ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AIFailureAnalysisProps {
  logContent: string;
  workflowName: string;
}

export function AIFailureAnalysis({ logContent, workflowName }: AIFailureAnalysisProps) {
  const [result, setResult] = useState<string | null>(null);
  const analysis = useAIFailureAnalysis();

  const handleAnalyze = () => {
    // Send last 200 lines to avoid huge token costs
    const lines = logContent.split("\n");
    const truncated = lines.slice(-200).join("\n");
    analysis.mutate(
      { logContent: truncated, workflowName },
      { onSuccess: (data) => setResult(data.content) }
    );
  };

  return (
    <div>
      <button
        onClick={handleAnalyze}
        disabled={analysis.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-red-600/20 border border-red-500/30 text-red-300 rounded-md hover:bg-red-600/30 disabled:opacity-50"
      >
        {analysis.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {analysis.isPending ? "Analyzing..." : "Analyze Failure"}
      </button>

      {analysis.isError && (
        <p className="mt-2 text-sm text-red-400">{analysis.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg">
          <div className="flex items-center gap-2 text-xs text-purple-400 mb-2">
            <Sparkles className="w-3 h-3" /> AI Failure Analysis
          </div>
          <div className="prose prose-invert prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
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
git add src/components/ai/ai-failure-analysis.tsx
git commit -m "feat: add AIFailureAnalysis component for CI log analysis"
```

### Task 12: Integrate failure analysis into run detail

Modify `src/components/actions/run-detail.tsx` — add failure analysis button when run has failed.

- [ ] **Step 1: Read the file**
- [ ] **Step 2: Add import**

```typescript
import { AIFailureAnalysis } from "@/components/ai/ai-failure-analysis";
```

- [ ] **Step 3: After the jobs list, if `run.conclusion === "failure"`, render AIFailureAnalysis. It needs log content — fetch it from the first failed job's logs. Add a simple fetch-and-display pattern.**
- [ ] **Step 4: Verify TypeScript compiles**: `npx tsc --noEmit`
- [ ] **Step 5: Commit**

```bash
git add src/components/actions/run-detail.tsx
git commit -m "feat: add AI failure analysis to failed run detail"
```

### Task 13: Build and test verification

- [ ] **Step 1: Run all unit tests**

```bash
npm test
```

Expected: All tests pass (15 existing + 2 new AI chat tests = 17)

- [ ] **Step 2: Run full build**

```bash
npm run build
```

Expected: Build succeeds

- [ ] **Step 3: Fix any errors and commit**

---

## Verification Checklist

- [ ] `src/app/api/ai/chat/route.ts` — shared AI endpoint with usage tracking
- [ ] `src/hooks/use-ai.ts` — has `useAISummary`, `useAIReview`, `useAITriage`, `useAIFailureAnalysis`
- [ ] `src/components/ai/ai-summary-button.tsx` — reusable summary trigger
- [ ] `src/components/ai/ai-review-panel.tsx` — diff annotations
- [ ] `src/components/ai/ai-triage-panel.tsx` — issue triage suggestions
- [ ] `src/components/ai/ai-failure-analysis.tsx` — CI failure explanation
- [ ] PR detail page has AI summary button
- [ ] Diff viewer has AI review button per file
- [ ] Merge box has AI commit message suggestion
- [ ] Issue detail page has AI triage in sidebar
- [ ] Failed run detail has AI failure analysis
- [ ] `npm run build` passes
- [ ] `npm test` passes
