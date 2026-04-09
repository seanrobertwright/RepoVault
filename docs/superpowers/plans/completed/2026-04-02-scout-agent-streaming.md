# AI Scout Agent Streaming Refactor — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the AI Scout into a streaming tool-use agent with web search (SearXNG), GitHub search, clarifying questions, and real-time SSE output.

**Architecture:** Tool-use AI agent using the existing `AIProvider` abstraction extended with `streamChatWithTools()`. Backend orchestrates an agent loop (AI streams text, calls tools, backend executes tools and feeds results back). Frontend consumes SSE events for progressive rendering.

**Tech Stack:** Next.js App Router, Anthropic SDK (tool use + streaming), OpenAI SDK (function calling + streaming), SearXNG (Docker), Server-Sent Events, React state for streaming messages.

**Spec:** `docs/superpowers/specs/2026-04-02-scout-agent-streaming-design.md`

---

## Chunk 1: Dev Environment & Tool Implementations

### Task 1: SearXNG Docker Compose Setup

**Files:**
- Create: `docker-compose.dev.yml`
- Create: `searxng/settings.yml`
- Modify: `.env.example`
- Modify: `.gitignore` (if needed for searxng data)

- [ ] **Step 1: Create SearXNG settings file**

```yaml
# searxng/settings.yml
use_default_settings: true

general:
  instance_name: "RepoVault Search"

search:
  safe_search: 0
  autocomplete: ""
  default_lang: "en"
  formats:
    - html
    - json

server:
  secret_key: "repovault-dev-searxng-key"
  limiter: false

engines:
  - name: google
    engine: google
    shortcut: g
  - name: bing
    engine: bing
    shortcut: b
  - name: duckduckgo
    engine: duckduckgo
    shortcut: ddg
  - name: github
    engine: github
    shortcut: gh
```

- [ ] **Step 2: Create docker-compose.dev.yml**

```yaml
# docker-compose.dev.yml
services:
  searxng:
    image: searxng/searxng:latest
    container_name: repovault-searxng
    ports:
      - "8888:8080"
    volumes:
      - ./searxng/settings.yml:/etc/searxng/settings.yml:ro
    environment:
      - SEARXNG_BASE_URL=http://localhost:8888
    restart: unless-stopped
```

- [ ] **Step 3: Add SEARXNG_URL to .env.example**

Add after the `PYTHON_AGENT_URL` line in `.env.example`:

```env
# SearXNG (web search for AI Scout)
SEARXNG_URL="http://localhost:8888"
```

Also add `SEARXNG_URL="http://localhost:8888"` to the actual `.env` file.

- [ ] **Step 4: Start SearXNG and verify**

Run: `docker compose -f docker-compose.dev.yml up -d`
Run: `curl "http://localhost:8888/search?q=fastapi+github&format=json&categories=it" | head -c 500`
Expected: JSON response with search results

- [ ] **Step 5: Commit**

```bash
git add docker-compose.dev.yml searxng/settings.yml .env.example
git commit -m "feat: add SearXNG dev container for AI Scout web search"
```

---

### Task 2: Web Search Tool Implementation

**Files:**
- Create: `src/lib/scout-ai/tools/web-search.ts`
- Create: `src/lib/scout-ai/tools/types.ts`

- [ ] **Step 1: Create tool types**

```typescript
// src/lib/scout-ai/tools/types.ts
export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface GitHubSearchResult {
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  topics: string[];
}

export interface GitHubRepoDetail extends GitHubSearchResult {
  license: string | null;
  openIssuesCount: number;
  lastCommitDate: string | null;
  createdAt: string;
  archived: boolean;
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}
```

- [ ] **Step 2: Implement web search tool**

```typescript
// src/lib/scout-ai/tools/web-search.ts
import type { WebSearchResult, ToolResult } from "./types";

const SEARXNG_URL = process.env.SEARXNG_URL || "http://localhost:8888";
const TIMEOUT_MS = 10_000;

export async function webSearch(
  query: string,
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    const url = new URL("/search", SEARXNG_URL);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("categories", "it");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    // Chain abort signals
    if (signal) {
      signal.addEventListener("abort", () => controller.abort());
    }

    const res = await fetch(url.toString(), {
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `SearXNG returned ${res.status}` };
    }

    const json = await res.json();
    const results: WebSearchResult[] = (json.results || [])
      .slice(0, 10)
      .map((r: { title?: string; url?: string; content?: string }) => ({
        title: r.title || "",
        url: r.url || "",
        snippet: r.content || "",
      }));

    return { success: true, data: results };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "Web search timed out" };
    }
    return {
      success: false,
      error: `Web search failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/scout-ai/tools/
git commit -m "feat: add web search tool using SearXNG"
```

---

### Task 3: GitHub Search & Repo Info Tools

**Files:**
- Create: `src/lib/scout-ai/tools/github-search.ts`
- Create: `src/lib/scout-ai/tools/github-repo-info.ts`
- Create: `src/lib/scout-ai/tools/index.ts`

- [ ] **Step 1: Implement GitHub search tool**

```typescript
// src/lib/scout-ai/tools/github-search.ts
import type { GitHubSearchResult, ToolResult } from "./types";

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;

export async function githubSearch(
  query: string,
  token: string,
  options?: { language?: string; minStars?: number },
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    let q = query;
    if (options?.language) q += ` language:${options.language}`;
    if (options?.minStars) q += ` stars:>=${options.minStars}`;

    const url = new URL("/search/repositories", GITHUB_API);
    url.searchParams.set("q", q);
    url.searchParams.set("sort", "stars");
    url.searchParams.set("order", "desc");
    url.searchParams.set("per_page", "15");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    if (signal) signal.addEventListener("abort", () => controller.abort());

    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `GitHub search returned ${res.status}` };
    }

    const json = await res.json();
    const results: GitHubSearchResult[] = (json.items || [])
      .slice(0, 15)
      .map((r: Record<string, unknown>) => ({
        fullName: r.full_name as string,
        name: r.name as string,
        owner: (r.owner as { login: string }).login,
        description: (r.description as string) || null,
        url: r.html_url as string,
        language: (r.language as string) || null,
        stargazersCount: r.stargazers_count as number,
        forksCount: r.forks_count as number,
        topics: (r.topics as string[]) || [],
      }));

    return { success: true, data: results };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "GitHub search timed out" };
    }
    return {
      success: false,
      error: `GitHub search failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
```

- [ ] **Step 2: Implement GitHub repo info tool**

```typescript
// src/lib/scout-ai/tools/github-repo-info.ts
import type { GitHubRepoDetail, ToolResult } from "./types";

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;

export async function githubRepoInfo(
  owner: string,
  repo: string,
  token: string,
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    if (signal) signal.addEventListener("abort", () => controller.abort());

    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `GitHub repo info returned ${res.status}` };
    }

    const r = await res.json();
    const detail: GitHubRepoDetail = {
      fullName: r.full_name,
      name: r.name,
      owner: r.owner.login,
      description: r.description || null,
      url: r.html_url,
      language: r.language || null,
      stargazersCount: r.stargazers_count,
      forksCount: r.forks_count,
      topics: r.topics || [],
      license: r.license?.spdx_id || null,
      openIssuesCount: r.open_issues_count,
      lastCommitDate: r.pushed_at || null,
      createdAt: r.created_at,
      archived: r.archived,
    };

    return { success: true, data: detail };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "GitHub repo info timed out" };
    }
    return {
      success: false,
      error: `GitHub repo info failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
```

- [ ] **Step 3: Create barrel export**

```typescript
// src/lib/scout-ai/tools/index.ts
export { webSearch } from "./web-search";
export { githubSearch } from "./github-search";
export { githubRepoInfo } from "./github-repo-info";
export type {
  WebSearchResult,
  GitHubSearchResult,
  GitHubRepoDetail,
  ToolResult,
} from "./types";
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/scout-ai/tools/
git commit -m "feat: add GitHub search and repo info tools for Scout agent"
```

---

## Chunk 2: AI Provider Tool-Use Streaming

### Task 4: Extend AIProvider Interface for Tool-Use Streaming

**Files:**
- Modify: `src/lib/ai/types.ts`

- [ ] **Step 1: Add tool-use types to types.ts**

Add after the existing `AIChunk` interface:

```typescript
// Tool definitions for AI providers
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>; // JSON Schema
}

// Chunks emitted during tool-use streaming
export interface AIToolChunk {
  type: "text" | "tool_call" | "tool_result" | "error" | "done";
  content: string;
  toolCall?: {
    id: string;
    name: string;
    input: Record<string, unknown>;
  };
  usage?: { inputTokens: number; outputTokens: number };
}

// Function that executes a tool and returns a result string
export type ToolExecutor = (
  name: string,
  input: Record<string, unknown>,
  signal?: AbortSignal
) => Promise<string>;
```

- [ ] **Step 2: Extend AIProvider interface**

Add to the existing `AIProvider` interface:

```typescript
export interface AIProvider {
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>;
  streamChat(messages: Message[], options?: ChatOptions): AsyncIterable<AIChunk>;
  streamChatWithTools?(
    messages: Message[],
    tools: ToolDefinition[],
    executeToolCall: ToolExecutor,
    options?: ChatOptions
  ): AsyncIterable<AIToolChunk>;
}
```

The `?` makes it optional — providers that don't support tool use (CLI providers) simply don't implement it.

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/types.ts
git commit -m "feat: add tool-use streaming types to AIProvider interface"
```

---

### Task 5: Implement Anthropic Tool-Use Streaming

**Files:**
- Modify: `src/lib/ai/providers/anthropic.ts`

- [ ] **Step 1: Read current anthropic.ts**

Read the full file to understand the existing structure before modifying.

- [ ] **Step 2: Add streamChatWithTools method**

Add the following method to the provider object returned by `createAnthropicProvider`, after the existing `streamChat` method. Reference the Anthropic SDK docs for tool-use streaming — the SDK uses `client.messages.stream()` with a `tools` parameter, and emits `content_block_start` events with `type: "tool_use"`.

```typescript
async *streamChatWithTools(
  messages: Message[],
  tools: ToolDefinition[],
  executeToolCall: ToolExecutor,
  options?: ChatOptions
): AsyncIterable<AIToolChunk> {
  const systemMessage = messages.find((m) => m.role === "system");
  const nonSystemMessages = messages.filter((m) => m.role !== "system");
  const maxRounds = 10;

  // Convert tools to Anthropic format
  const anthropicTools = tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));

  // Accumulate messages for multi-turn tool use
  let currentMessages = nonSystemMessages.map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  for (let round = 0; round < maxRounds; round++) {
    const stream = client.messages.stream({
      model: options?.model || model,
      max_tokens: options?.maxTokens || 4096,
      temperature: options?.temperature ?? 0.7,
      system: systemMessage?.content || "",
      messages: currentMessages,
      tools: anthropicTools,
      ...(options?.signal ? { signal: options.signal } : {}),
    });

    let hasToolUse = false;
    const contentBlocks: Array<{ type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string }> = [];

    for await (const event of stream) {
      if (event.type === "content_block_delta") {
        const delta = event.delta as Record<string, unknown>;
        if (delta.type === "text_delta" && typeof delta.text === "string") {
          yield { type: "text", content: delta.text };
        }
      } else if (event.type === "content_block_start") {
        const block = event.content_block as Record<string, unknown>;
        if (block.type === "tool_use") {
          hasToolUse = true;
        }
      }
    }

    const finalMessage = await stream.finalMessage();

    // Collect content blocks
    for (const block of finalMessage.content) {
      if (block.type === "text") {
        contentBlocks.push({ type: "text", text: block.text });
      } else if (block.type === "tool_use") {
        contentBlocks.push({
          type: "tool_use",
          id: block.id,
          name: block.name,
          input: block.input as Record<string, unknown>,
        });
      }
    }

    // If no tool calls, we're done
    if (!hasToolUse) {
      yield {
        type: "done",
        content: "",
        usage: {
          inputTokens: finalMessage.usage.input_tokens,
          outputTokens: finalMessage.usage.output_tokens,
        },
      };
      return;
    }

    // Execute tool calls and build tool results
    const toolResults: Array<{ type: "tool_result"; tool_use_id: string; content: string }> = [];

    for (const block of contentBlocks) {
      if (block.type === "tool_use" && block.id && block.name && block.input) {
        yield {
          type: "tool_call",
          content: "",
          toolCall: { id: block.id, name: block.name, input: block.input },
        };

        try {
          const result = await executeToolCall(block.name, block.input, options?.signal);
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: result,
          });
        } catch (err) {
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
          });
        }
      }
    }

    // Add assistant message and tool results to conversation
    currentMessages = [
      ...currentMessages,
      { role: "assistant" as const, content: finalMessage.content as unknown as string },
      { role: "user" as const, content: toolResults as unknown as string },
    ];
  }

  // Max rounds exceeded
  yield { type: "error", content: "Max tool call rounds exceeded" };
}
```

**Note:** The Anthropic SDK has specific types for multi-turn tool use messages. The implementer should reference the Anthropic SDK types and adjust the message format accordingly — `content` for assistant messages with tool use is an array of content blocks, and tool results are sent as `user` messages with `tool_result` content blocks. The above is a structural guide; exact type coercion will depend on the installed SDK version.

- [ ] **Step 3: Verify types compile**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors (or only pre-existing ones)

- [ ] **Step 4: Commit**

```bash
git add src/lib/ai/providers/anthropic.ts
git commit -m "feat: add streamChatWithTools to Anthropic provider"
```

---

### Task 6: Implement OpenAI-Compat Tool-Use Streaming

**Files:**
- Modify: `src/lib/ai/providers/openai-compat.ts`

- [ ] **Step 1: Read current openai-compat.ts**

Read the full file to understand the existing structure.

- [ ] **Step 2: Add streamChatWithTools method**

Add the following method to the provider object returned by `createOpenAICompatProvider`, after the existing `streamChat` method.

**Key differences from Anthropic:**
- Tools are defined as `{ type: "function", function: { name, description, parameters } }`
- Tool call arguments stream as partial JSON strings that must be accumulated
- Tool results are sent as `{ role: "tool", tool_call_id, content }` messages
- The assistant's message includes `tool_calls` array (must be preserved in history)

```typescript
async *streamChatWithTools(
  messages: Message[],
  tools: ToolDefinition[],
  executeToolCall: ToolExecutor,
  options?: ChatOptions
): AsyncIterable<AIToolChunk> {
  const maxRounds = 10;

  // Convert tools to OpenAI format
  const openaiTools = tools.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));

  // Accumulate messages for multi-turn
  const currentMessages = messages.map((m) => ({
    role: m.role as "system" | "user" | "assistant",
    content: m.content,
  }));

  for (let round = 0; round < maxRounds; round++) {
    const stream = await client.chat.completions.create({
      model: options?.model || model,
      max_tokens: options?.maxTokens || 4096,
      temperature: options?.temperature ?? 0.7,
      messages: currentMessages,
      tools: openaiTools,
      stream: true,
      stream_options: { include_usage: true },
    });

    // Accumulate tool calls from streaming deltas
    const toolCalls: Map<number, { id: string; name: string; arguments: string }> = new Map();
    let hasToolCalls = false;
    let assistantContent = "";

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta;

      // Stream text content
      if (delta?.content) {
        assistantContent += delta.content;
        yield { type: "text", content: delta.content };
      }

      // Accumulate tool call deltas
      if (delta?.tool_calls) {
        hasToolCalls = true;
        for (const tc of delta.tool_calls) {
          const existing = toolCalls.get(tc.index) || { id: "", name: "", arguments: "" };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name = tc.function.name;
          if (tc.function?.arguments) existing.arguments += tc.function.arguments;
          toolCalls.set(tc.index, existing);
        }
      }

      // Usage in final chunk
      if (chunk.usage && !hasToolCalls) {
        yield {
          type: "done",
          content: "",
          usage: {
            inputTokens: chunk.usage.prompt_tokens,
            outputTokens: chunk.usage.completion_tokens,
          },
        };
        return;
      }
    }

    // If no tool calls, we're done
    if (!hasToolCalls) {
      yield { type: "done", content: "", usage: undefined };
      return;
    }

    // Execute tool calls
    const toolCallsArray = [...toolCalls.values()];
    const toolResults: Array<{ role: "tool"; tool_call_id: string; content: string }> = [];

    for (const tc of toolCallsArray) {
      let input: Record<string, unknown> = {};
      try {
        input = JSON.parse(tc.arguments);
      } catch {
        input = { raw: tc.arguments };
      }

      yield {
        type: "tool_call",
        content: "",
        toolCall: { id: tc.id, name: tc.name, input },
      };

      try {
        const result = await executeToolCall(tc.name, input, options?.signal);
        toolResults.push({ role: "tool", tool_call_id: tc.id, content: result });
      } catch (err) {
        toolResults.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        });
      }
    }

    // Add assistant message (with tool_calls) and tool results to history
    currentMessages.push({
      role: "assistant",
      content: assistantContent,
      tool_calls: toolCallsArray.map((tc) => ({
        id: tc.id,
        type: "function",
        function: { name: tc.name, arguments: tc.arguments },
      })),
    } as unknown as typeof currentMessages[number]);

    for (const result of toolResults) {
      currentMessages.push(result as unknown as typeof currentMessages[number]);
    }
  }

  yield { type: "error", content: "Max tool call rounds exceeded" };
}
```

- [ ] **Step 3: Verify types compile**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/lib/ai/providers/openai-compat.ts
git commit -m "feat: add streamChatWithTools to OpenAI-compat provider"
```

---

## Chunk 3: Streaming API Endpoint & Agent Orchestration

### Task 7: Scout Tool Definitions & Executor

**Files:**
- Create: `src/lib/scout-ai/agent.ts`

- [ ] **Step 1: Create the tool definitions and executor**

This file defines the tool schemas (for the AI) and the executor function (that routes tool calls to implementations).

```typescript
// src/lib/scout-ai/agent.ts
import type { ToolDefinition, ToolExecutor } from "@/lib/ai/types";
import { webSearch } from "./tools/web-search";
import { githubSearch } from "./tools/github-search";
import { githubRepoInfo } from "./tools/github-repo-info";
import type { GitHubRepoDetail } from "./tools/types";

export const SCOUT_TOOLS: ToolDefinition[] = [
  {
    name: "web_search",
    description:
      "Search the web for GitHub repositories, blog posts, awesome-lists, and developer discussions. Use this for broad discovery — it finds repos mentioned in articles, Reddit, HN, etc. that may not rank well in GitHub's own search.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query, e.g. 'best Python RAG frameworks 2026 github'",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "github_search",
    description:
      "Search GitHub repositories directly. Use this for targeted searches with language and star filters. Good fallback when web search is unavailable.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        language: { type: "string", description: "Filter by programming language" },
        minStars: { type: "number", description: "Minimum star count" },
      },
      required: ["query"],
    },
  },
  {
    name: "github_repo_info",
    description:
      "Get detailed information about a specific GitHub repository. Use this to fetch full data (stars, license, activity, topics) for repos you want to recommend.",
    inputSchema: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repository owner (e.g. 'facebook')" },
        repo: { type: "string", description: "Repository name (e.g. 'react')" },
      },
      required: ["owner", "repo"],
    },
  },
];

export function createToolExecutor(
  githubToken: string,
  repoCollector: GitHubRepoDetail[]
): ToolExecutor {
  return async (name, input, signal) => {
    switch (name) {
      case "web_search": {
        const result = await webSearch(input.query as string, signal);
        if (!result.success) return JSON.stringify({ error: result.error });
        return JSON.stringify(result.data);
      }
      case "github_search": {
        const result = await githubSearch(
          input.query as string,
          githubToken,
          { language: input.language as string, minStars: input.minStars as number },
          signal
        );
        if (!result.success) return JSON.stringify({ error: result.error });
        return JSON.stringify(result.data);
      }
      case "github_repo_info": {
        const result = await githubRepoInfo(
          input.owner as string,
          input.repo as string,
          githubToken,
          signal
        );
        if (!result.success) return JSON.stringify({ error: result.error });
        // Collect repo details for the final repos event
        repoCollector.push(result.data as GitHubRepoDetail);
        return JSON.stringify(result.data);
      }
      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  };
}
```

The `repoCollector` array accumulates `github_repo_info` results. The streaming endpoint uses this to build the final `repos` SSE event.

- [ ] **Step 2: Commit**

```bash
git add src/lib/scout-ai/agent.ts
git commit -m "feat: add Scout tool definitions and executor"
```

---

### Task 8: Scout System Prompt

**Files:**
- Create: `src/lib/scout-ai/system-prompt.ts`

- [ ] **Step 1: Create the system prompt builder**

```typescript
// src/lib/scout-ai/system-prompt.ts
import type { UserContext } from "./types";

export function buildScoutSystemPrompt(userContext?: UserContext): string {
  const userCollectionSummary = userContext?.repos?.length
    ? `The user's repository collection includes ${userContext.repos.length} repos. ` +
      `Top languages: ${getTopLanguages(userContext).join(", ")}. ` +
      `Common topics: ${getTopTags(userContext).join(", ")}.`
    : "The user has no repos in their collection yet.";

  return `You are an expert GitHub repository scout. You help developers discover the right tools, libraries, and frameworks through natural conversation.

## Your Approach

1. **Assess the query.** If the user's request is vague or broad, ask 1-2 focused clarifying questions before searching. If the request is specific enough to act on, go straight to searching.

2. **Search strategically.** Use web_search for broad discovery (blog posts, awesome-lists, community discussions). Extract GitHub repo names from results, then use github_repo_info to get structured data. Fall back to github_search if web search is unavailable or insufficient.

3. **Recommend thoughtfully.** For each repo you recommend, explain specifically *why* it fits the user's needs — don't just describe what it does. Consider maintenance status, documentation quality, community health, and compatibility with the user's stack.

4. **Iterate.** After showing results, offer to refine. Ask if they want something more lightweight, in a different language, or with different trade-offs.

## User Context

${userCollectionSummary}

${userContext?.feedback?.length ? `The user has given feedback on repos: ${userContext.feedback.map((f) => `${f.repoFullName} (${f.feedback})`).join(", ")}.` : ""}

## Rules

- Always use tools to back up your recommendations with real data. Never recommend repos without fetching their details first.
- When a tool fails (e.g., web search is unavailable), gracefully fall back to alternatives and tell the user.
- Prefer repos that are actively maintained (commits in last 6 months), well-documented, and have meaningful adoption.
- Keep responses conversational and concise. Don't dump walls of text.
- When recommending repos, structure your output clearly with the repo's full name (owner/repo) so the system can extract structured data.`;
}

function getTopLanguages(ctx: UserContext): string[] {
  const counts = new Map<string, number>();
  for (const repo of ctx.repos) {
    if (repo.language) counts.set(repo.language, (counts.get(repo.language) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([lang]) => lang);
}

function getTopTags(ctx: UserContext): string[] {
  const counts = new Map<string, number>();
  for (const repo of ctx.repos) {
    for (const tag of repo.tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/scout-ai/system-prompt.ts
git commit -m "feat: add Scout agent system prompt builder"
```

---

### Task 9: SSE Streaming Endpoint

**Files:**
- Create: `src/app/api/chat/[sessionId]/messages/stream/route.ts`

- [ ] **Step 1: Create the streaming endpoint**

This is the core orchestration — it ties together auth, user context, AI provider, tools, and SSE streaming.

```typescript
// src/app/api/chat/[sessionId]/messages/stream/route.ts
import { NextRequest } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAISettings } from "@/lib/ai/ai-settings";
import { createAIProvider } from "@/lib/ai/provider-factory";
import { buildUserContext } from "@/lib/scout-ai/context";
import { buildScoutSystemPrompt } from "@/lib/scout-ai/system-prompt";
import { SCOUT_TOOLS, createToolExecutor } from "@/lib/scout-ai/agent";
import { logUsage } from "@/lib/ai/usage-tracker";
import type { Message } from "@/lib/ai/types";
import type { RepoSuggestion } from "@/lib/scout-ai/types";
import type { GitHubRepoDetail } from "@/lib/scout-ai/tools/types";

export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id || !session?.accessToken) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { sessionId } = await params;

  // Verify session ownership
  const chatSession = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId: session.user.id },
  });
  if (!chatSession) {
    return new Response(JSON.stringify({ error: "Session not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { content } = (await request.json()) as { content: string };
  if (!content?.trim()) {
    return new Response(JSON.stringify({ error: "Content required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Save user message immediately
  const userMessage = await prisma.chatMessage.create({
    data: { sessionId, role: "user", content: content.trim() },
  });

  // Update session title on first message
  const messageCount = await prisma.chatMessage.count({ where: { sessionId } });
  if (messageCount === 1) {
    const title = content.trim().slice(0, 60) + (content.trim().length > 60 ? "..." : "");
    await prisma.chatSession.update({ where: { id: sessionId }, data: { title } });
  }

  // Load context
  const { userContext } = await buildUserContext(session.user.id);
  const githubToken = session.accessToken;

  // Load AI provider
  const aiSettings = await getAISettings();
  const provider = await createAIProvider(aiSettings);
  if (!provider?.streamChatWithTools) {
    return new Response(
      JSON.stringify({ error: "AI provider does not support tool-use streaming" }),
      { status: 501, headers: { "Content-Type": "application/json" } }
    );
  }

  // Build conversation history
  const history = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" },
    select: { role: true, content: true },
  });

  const messages: Message[] = [
    { role: "system", content: buildScoutSystemPrompt(userContext) },
    ...history.map((m) => ({ role: m.role as "system" | "user" | "assistant", content: m.content })),
  ];

  // Set up tool executor with repo collector
  const repoCollector: GitHubRepoDetail[] = [];
  const executeToolCall = createToolExecutor(githubToken, repoCollector);

  // Create SSE stream
  const encoder = new TextEncoder();
  const abortController = new AbortController();

  // Overall timeout
  const overallTimeout = setTimeout(() => abortController.abort(), 60_000);

  const stream = new ReadableStream({
    async start(controller) {
      function send(event: string, data: unknown) {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      }

      try {
        let accumulatedText = "";

        const aiStream = provider.streamChatWithTools!(
          messages,
          SCOUT_TOOLS,
          executeToolCall,
          {
            model: aiSettings.model,
            maxTokens: 4096,
            temperature: 0.7,
            signal: abortController.signal,
          }
        );

        for await (const chunk of aiStream) {
          switch (chunk.type) {
            case "text":
              accumulatedText += chunk.content;
              send("text", { content: chunk.content });
              break;
            case "tool_call":
              if (chunk.toolCall) {
                send("tool_call", {
                  tool: chunk.toolCall.name,
                  query: chunk.toolCall.input.query || `${chunk.toolCall.input.owner}/${chunk.toolCall.input.repo}`,
                });
              }
              break;
            case "error":
              send("error", { message: chunk.content });
              break;
            case "done": {
              // Build repo suggestions from collected repo details
              // Extract per-repo reasoning from the AI's accumulated text
              const suggestions: RepoSuggestion[] = repoCollector.map((repo) => {
                // Try to find the paragraph where the AI discusses this repo
                const repoMention = extractRepoReasoning(accumulatedText, repo.fullName, repo.name);
                return {
                  repo: {
                    githubId: 0,
                    fullName: repo.fullName,
                    name: repo.name,
                    owner: repo.owner,
                    description: repo.description,
                    url: repo.url,
                    language: repo.language,
                    stargazersCount: repo.stargazersCount,
                    forksCount: repo.forksCount,
                  },
                  why: repoMention || repo.description || "",
                  relevanceScore: 0, // AI text is the primary signal, not a numeric score
                  relevantFeatures: repo.topics.slice(0, 5),
                };
              });

              if (suggestions.length > 0) {
                send("repos", { suggestions });
              }

              // Save assistant message
              const assistantMessage = await prisma.chatMessage.create({
                data: {
                  sessionId,
                  role: "assistant",
                  content: accumulatedText,
                  repoResults: suggestions.length > 0 ? JSON.stringify(suggestions) : null,
                },
              });

              // Log usage
              if (chunk.usage) {
                await logUsage({
                  feature: "scout-stream",
                  provider: aiSettings.provider,
                  model: aiSettings.model,
                  inputTokens: chunk.usage.inputTokens,
                  outputTokens: chunk.usage.outputTokens,
                });
              }

              send("done", {
                messageId: assistantMessage.id,
                usage: chunk.usage || null,
              });
              break;
            }
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Stream failed";
        send("error", { message });
      } finally {
        clearTimeout(overallTimeout);
        controller.close();
      }
    },
    cancel() {
      abortController.abort();
      clearTimeout(overallTimeout);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

- [ ] **Step 2: Add extractRepoReasoning helper**

Add this helper function at the bottom of the same file (or inline above the `POST` handler):

```typescript
/**
 * Extract the paragraph/sentence where the AI discusses a specific repo.
 * Looks for the repo's full name or short name in the accumulated text
 * and returns the surrounding context.
 */
function extractRepoReasoning(
  text: string,
  fullName: string,
  shortName: string
): string | null {
  // Split text into paragraphs (double newline) or sentences
  const paragraphs = text.split(/\n\n+/);

  // Find paragraph mentioning this repo
  for (const para of paragraphs) {
    if (para.includes(fullName) || para.includes(shortName)) {
      // Clean up and return first 300 chars
      const cleaned = para.replace(/[*#_`]/g, "").trim();
      return cleaned.length > 300 ? cleaned.slice(0, 297) + "..." : cleaned;
    }
  }

  return null;
}
```

- [ ] **Step 3: Verify types compile**

Run: `npx tsc --noEmit --pretty 2>&1 | head -30`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/app/api/chat/[sessionId]/messages/stream/
git commit -m "feat: add SSE streaming endpoint for Scout agent"
```

---

## Chunk 4: Frontend — Streaming Chat UI

### Task 10: SSE Stream Consumer Hook

**Files:**
- Create: `src/hooks/use-scout-stream.ts`

- [ ] **Step 1: Create the streaming hook**

```typescript
// src/hooks/use-scout-stream.ts
"use client";

import { useCallback, useRef, useState } from "react";
import type { RepoSuggestion } from "@/lib/scout-ai/types";

interface StreamState {
  isStreaming: boolean;
  streamedText: string;
  toolStatus: string | null; // e.g. "Searching the web..."
  repos: RepoSuggestion[];
  error: string | null;
}

const TOOL_LABELS: Record<string, string> = {
  web_search: "Searching the web",
  github_search: "Searching GitHub",
  github_repo_info: "Fetching repo details",
};

export function useScoutStream() {
  const [state, setState] = useState<StreamState>({
    isStreaming: false,
    streamedText: "",
    toolStatus: null,
    repos: [],
    error: null,
  });
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (
      sessionId: string,
      content: string,
      onDone?: (messageId: string) => void
    ) => {
      // Reset state
      setState({
        isStreaming: true,
        streamedText: "",
        toolStatus: null,
        repos: [],
        error: null,
      });

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(
          `/api/chat/${sessionId}/messages/stream`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
            signal: controller.signal,
          }
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Stream failed" }));
          setState((s) => ({
            ...s,
            isStreaming: false,
            error: err.error || `HTTP ${res.status}`,
          }));
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setState((s) => ({ ...s, isStreaming: false, error: "No stream body" }));
          return;
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Parse SSE events from buffer
          const lines = buffer.split("\n");
          buffer = lines.pop() || ""; // Keep incomplete line in buffer

          let eventType = "";
          for (const line of lines) {
            if (line.startsWith("event: ")) {
              eventType = line.slice(7).trim();
            } else if (line.startsWith("data: ") && eventType) {
              try {
                const data = JSON.parse(line.slice(6));
                handleEvent(eventType, data, setState, onDone);
              } catch {
                // Ignore malformed JSON
              }
              eventType = "";
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          // User cancelled
        } else {
          setState((s) => ({
            ...s,
            error: err instanceof Error ? err.message : "Stream failed",
          }));
        }
      } finally {
        setState((s) => ({ ...s, isStreaming: false, toolStatus: null }));
        abortRef.current = null;
      }
    },
    []
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { ...state, sendMessage, cancel };
}

function handleEvent(
  type: string,
  data: Record<string, unknown>,
  setState: React.Dispatch<React.SetStateAction<StreamState>>,
  onDone?: (messageId: string) => void
) {
  switch (type) {
    case "text":
      setState((s) => ({
        ...s,
        streamedText: s.streamedText + (data.content as string),
        toolStatus: null, // Clear tool status when text resumes
      }));
      break;
    case "tool_call":
      setState((s) => ({
        ...s,
        toolStatus:
          TOOL_LABELS[data.tool as string] ||
          `Using ${data.tool}...`,
      }));
      break;
    case "repos":
      setState((s) => ({
        ...s,
        repos: data.suggestions as RepoSuggestion[],
      }));
      break;
    case "done":
      onDone?.(data.messageId as string);
      break;
    case "error":
      setState((s) => ({
        ...s,
        error: data.message as string,
      }));
      break;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-scout-stream.ts
git commit -m "feat: add useScoutStream hook for SSE consumption"
```

---

### Task 11: Refactor ScoutChat Component for Streaming

**Files:**
- Modify: `src/components/scout/scout-chat.tsx`

This is the largest single change. The component needs to:
1. Use `useScoutStream` instead of the synchronous fetch
2. Render a "live" streaming message while the AI responds
3. Show tool status indicators inline
4. Remove refinement chips/presets
5. Append repo cards when the `repos` event fires

- [ ] **Step 1: Read the current scout-chat.tsx in full**

Read the entire file to understand all state, effects, and rendering.

- [ ] **Step 2: Remove refinement-related code**

Remove from the component:
- The `Refinement` interface (lines ~75-78)
- The `REFINEMENT_PRESETS` constant (lines ~80-87)
- The `refinements` state, `addRefinement`, `removeRefinement`, `clearRefinements` hooks (lines ~130-144)
- The active refinements bar JSX (lines ~432-469)
- The `onAddRefinement` prop passed to `ScoutSuggestionWrapper` (line ~495-506)
- The `refinements` field in the fetch body (line ~289)

- [ ] **Step 3: Integrate useScoutStream**

Add to the component:

```typescript
import { useScoutStream } from "@/hooks/use-scout-stream";
```

Inside the component, add:

```typescript
const {
  isStreaming,
  streamedText,
  toolStatus,
  repos: streamedRepos,
  error: streamError,
  sendMessage: streamSend,
  cancel: cancelStream,
} = useScoutStream();
```

- [ ] **Step 4: Replace the sendMessage function**

Replace the existing `sendMessage` with a new version that:
1. Creates session if needed (same as before)
2. Adds optimistic user message to local state (same as before)
3. Calls `streamSend(sessionId, content, onDone)` instead of `fetch`
4. In `onDone`, reload the session messages to get the persisted assistant message with its DB ID

```typescript
const sendMessage = useCallback(async () => {
  const userContent = input.trim();
  if (!userContent || isStreaming) return;
  setInput("");

  // Create session if needed
  let sid = activeSessionId;
  if (!sid) {
    const res = await fetch("/api/chat", { method: "POST" });
    const data = await res.json();
    sid = data.id;
    setActiveSessionId(sid);
    setSessions((prev) => [data, ...prev]);
  }

  // Optimistic user message
  const tempId = `temp-${Date.now()}`;
  setMessages((prev) => [
    ...prev,
    { id: tempId, role: "user", content: userContent, repoResults: null, createdAt: new Date().toISOString() },
  ]);

  // Stream
  await streamSend(sid!, userContent, async () => {
    // Reload messages to get the persisted assistant message
    const res = await fetch(`/api/chat/${sid}`);
    if (res.ok) {
      const data = await res.json();
      setMessages(
        data.messages.map((m: Record<string, unknown>) => ({
          ...m,
          repoResults: m.repoResults ? JSON.parse(m.repoResults as string) : null,
        }))
      );
    }
  });
}, [input, isStreaming, activeSessionId, streamSend]);
```

- [ ] **Step 5: Render streaming state in the message area**

After the existing messages list, add a live streaming message bubble when `isStreaming` is true:

```tsx
{/* Live streaming message */}
{isStreaming && (
  <div className="space-y-2">
    <ChatMessageBubble
      role="assistant"
      content={streamedText || ""}
      createdAt={new Date().toISOString()}
    />
    {toolStatus && (
      <div className="flex items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground animate-pulse">
        <Loader2 className="w-3 h-3 animate-spin" />
        {toolStatus}...
      </div>
    )}
    {streamedRepos.length > 0 && streamedRepos.map((suggestion, i) => (
      <ScoutSuggestionWrapper
        key={i}
        suggestion={suggestion}
        userRepoFullNames={userRepoFullNames}
        onViewerOpen={/* existing handler */}
      />
    ))}
  </div>
)}
```

- [ ] **Step 6: Replace isSending references**

Replace all uses of `isSending` state with `isStreaming` from the hook. This controls input disable state and any loading indicators.

- [ ] **Step 7: Verify types compile**

Run: `npx tsc --noEmit --pretty 2>&1 | head -30`
Expected: No errors

- [ ] **Step 8: Commit**

```bash
git add src/components/scout/scout-chat.tsx
git commit -m "feat: refactor ScoutChat for streaming with tool status indicators"
```

---

## Chunk 5: Integration Testing & Cleanup

### Task 12: End-to-End Verification

**Files:** None (testing only)

- [ ] **Step 1: Ensure SearXNG is running**

Run: `docker compose -f docker-compose.dev.yml up -d`
Run: `curl "http://localhost:8888/search?q=test&format=json" | head -c 200`
Expected: JSON with results

- [ ] **Step 2: Test the streaming endpoint directly**

Run in browser console or via curl:
```bash
curl -N -X POST http://localhost:6809/api/chat/TEST_SESSION_ID/messages/stream \
  -H "Content-Type: application/json" \
  -d '{"content": "Find me a good Python web framework"}'
```

Verify: SSE events stream back with `event: text`, `event: tool_call`, `event: repos`, `event: done`

- [ ] **Step 3: Test the full UI flow**

1. Open http://localhost:6809/scout
2. Type a vague query: "I need something for data processing"
3. Verify: AI asks a clarifying question (streamed text, no repo cards)
4. Answer the question
5. Verify: AI searches (tool status indicators appear), then streams recommendations with repo cards
6. Verify: Session is saved and reloadable

- [ ] **Step 4: Test tool failure graceful degradation**

1. Stop SearXNG: `docker compose -f docker-compose.dev.yml down`
2. Send a message in Scout
3. Verify: AI falls back to github_search, mentions web search was unavailable
4. Restart SearXNG: `docker compose -f docker-compose.dev.yml up -d`

---

### Task 13: Cleanup Legacy Code

**Files:**
- Modify: `src/lib/scout-ai/index.ts` — update exports
- Modify: `src/lib/scout-ai/scoring.ts` — remove `buildSearchQueries()`
- Modify: `src/app/api/chat/[sessionId]/messages/route.ts` — add deprecation notice
- Modify: `src/components/scout/scout-chat.tsx` — remove leftover dead code

- [ ] **Step 1: Update scout-ai barrel exports**

Add new exports to `src/lib/scout-ai/index.ts`:
```typescript
export { SCOUT_TOOLS, createToolExecutor } from "./agent";
export { buildScoutSystemPrompt } from "./system-prompt";
```

- [ ] **Step 2: Remove `buildSearchQueries` from scoring.ts**

Remove the `buildSearchQueries()` function from `src/lib/scout-ai/scoring.ts` (it was used by the old messages route to construct GitHub search queries — now replaced by AI-driven tool calls). Also remove it from the barrel export in `index.ts` if present.

- [ ] **Step 3: Deprecate old messages endpoint**

Add a deprecation header and log warning to the top of the POST handler in `src/app/api/chat/[sessionId]/messages/route.ts`:

```typescript
// At the top of the POST handler, before any logic:
console.warn("[DEPRECATED] POST /api/chat/[sessionId]/messages — use /messages/stream instead");
```

Remove the direct GitHub search logic (`buildSearchQueries()` calls and `searchGitHubRepos()` calls) from this file. The old endpoint should still work as a basic non-streaming fallback using `generateScoutResponse()` with an empty repos array, but the GitHub search orchestration moves to the new streaming endpoint.

- [ ] **Step 4: Remove unused imports in scout-chat.tsx**

Remove any remaining imports for:
- Refinement types and constants (already removed in Task 11)
- Old fetch-based sendMessage patterns
- Any unused imports flagged by TypeScript

- [ ] **Step 5: Verify clean build**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/lib/scout-ai/ src/app/api/chat/ src/components/scout/scout-chat.tsx
git commit -m "refactor: clean up legacy Scout code, deprecate old endpoint"
```

---

### Task 14: Add SearXNG to Production Docker Compose

**Files:**
- Modify: `docker-compose.yml`

- [ ] **Step 1: Add SearXNG service to production compose**

Add after the `agent` service:

```yaml
  searxng:
    image: searxng/searxng:latest
    container_name: repovault-searxng
    volumes:
      - ./searxng/settings.yml:/etc/searxng/settings.yml:ro
    environment:
      - SEARXNG_BASE_URL=http://searxng:8080
    restart: unless-stopped
```

Add `SEARXNG_URL=http://searxng:8080` to the `app` service's environment.

Add `searxng` to the `app` service's `depends_on`.

- [ ] **Step 2: Commit**

```bash
git add docker-compose.yml
git commit -m "feat: add SearXNG to production Docker Compose"
```
