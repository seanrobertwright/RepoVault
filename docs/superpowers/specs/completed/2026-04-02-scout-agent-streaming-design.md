# AI Scout Agent Refactor — Streaming + Web Search + Clarifying Questions

**Date:** 2026-04-02
**Status:** Approved

## Overview

Refactor the AI Scout from a synchronous request/response flow into a streaming tool-use AI agent that can ask clarifying questions, search the web and GitHub, and present recommendations progressively.

## Architecture: Tool-Use Agent

The Scout becomes a tool-use AI agent. On each user message, the backend starts a streaming AI call with a system prompt and a set of tools. The AI decides what to do on each turn:

- If the query is vague, respond with clarifying questions (plain text, streamed)
- If there's enough context, call tools to search and analyze repos, stream recommendations
- After showing results, offer to refine based on the conversation

### Agent Loop

1. User sends message
2. Backend starts streaming AI call with tools available
3. AI streams text tokens to the client in real-time
4. If AI invokes a tool, backend executes it silently, feeds results back to the AI, continues streaming
5. When AI finishes, repo suggestions are constructed from accumulated `github_repo_info` tool results and sent as a final `repos` event
6. Client renders streamed text as it arrives, then appends repo cards at the end

### Agent Loop Guardrails

- **Max tool rounds: 10** — after 10 tool calls in a single turn, the AI is forced to respond with whatever it has. Prevents infinite loops.
- **Per-tool timeout: 10 seconds** — if a tool call (web search, GitHub API) doesn't respond in 10s, return an error result to the AI so it can adapt (e.g., skip web search and fall back to `github_search`).
- **Overall stream timeout: 60 seconds** — hard cutoff for the entire response. Backend sends an `error` event and closes the stream.
- **Client cancellation** — if the user navigates away or the connection drops, the backend aborts the AI call and any in-flight tool executions via `AbortController`.
- **Tool failure handling** — when a tool call fails, the backend returns a structured error to the AI (e.g., `{ error: "SearXNG unavailable" }`). The AI is instructed in its system prompt to gracefully fall back (e.g., use `github_search` instead of `web_search`).

### AI Provider

Uses the existing `AIProvider` abstraction from `src/lib/ai/provider-factory.ts`. The `streamChat()` method already exists on all providers. Tool-use streaming requires extending the provider interface:

- **Anthropic**: Use `messages.stream()` with `tools` parameter. Anthropic's streaming emits `content_block_start`, `content_block_delta` (text), `tool_use` blocks. The backend processes these to relay text chunks and execute tool calls.
- **OpenAI-compatible**: Use `stream: true` with `functions`/`tools` parameter. OpenAI streaming emits `delta.content` for text and `delta.tool_calls` for function calls.

A new method `streamChatWithTools(messages, tools, options)` is added to the `AIProvider` interface, implemented for Anthropic and OpenAI-compat providers. CLI providers (claude-cli, codex-cli, gemini-cli) fall back to non-streaming behavior.

### Tools

| Tool | Input | Output | Purpose |
|------|-------|--------|---------|
| `web_search` | `{ query: string }` | Top 10 results (title, URL, snippet) | Search via SearXNG for blog posts, awesome-lists, discussions mentioning repos |
| `github_search` | `{ query: string, language?: string, minStars?: number }` | Top 15 repos (name, description, stars, language, URL) | Direct GitHub API search |
| `github_repo_info` | `{ owner: string, repo: string }` | Full repo data (stars, forks, language, description, last commit, license, topics, open issues) | Fetch structured details for a specific repo |

Result count limits (10 for web, 15 for GitHub) balance discovery breadth against token consumption. The AI can make multiple calls if it needs more.

Typical AI strategy: `web_search` for broad discovery, extract GitHub URLs from results, `github_repo_info` on each promising repo, fall back to `github_search` if web search is insufficient. Can do multiple rounds.

## Streaming Protocol (SSE)

New endpoint: `POST /api/chat/[sessionId]/messages/stream`

The existing `POST /api/chat/[sessionId]/messages` endpoint is deprecated but kept for backward compatibility during migration. It will be removed once the streaming endpoint is stable.

Server-Sent Events with typed payloads:

| Event | Payload | Purpose |
|-------|---------|---------|
| `text` | `{ content: "..." }` | AI text chunk (streams word-by-word) |
| `tool_call` | `{ tool: "web_search", query: "..." }` | AI invoked a tool — client shows status indicator |
| `repos` | `{ suggestions: RepoSuggestion[] }` | Final structured repo suggestions |
| `done` | `{ messageId: string, usage: { inputTokens, outputTokens } }` | Stream complete, message saved |
| `error` | `{ message: "..." }` | Error occurred |

### Repo Suggestion Extraction

The `repos` event payload is constructed server-side from accumulated `github_repo_info` tool results during the agent loop. The backend collects all `github_repo_info` responses, and when the AI's final text references specific repos with its reasoning, the backend matches them to build `RepoSuggestion[]` objects with `why`, `relevanceScore`, and `relevantFeatures` parsed from the AI's text output. If parsing fails, the backend falls back to using the raw tool results with the AI's full text as the `why` field.

## AI Behavior & System Prompt

**Identity:** Expert GitHub repository scout that helps developers discover tools and libraries through conversation.

**Decision rules:**
- Vague queries (e.g., "I need something for my backend") → ask 1-2 focused clarifying questions before searching
- Specific queries (e.g., "Python FastAPI rate limiting middleware") → go straight to searching
- After initial results → offer to refine ("Want something more lightweight?", "Should I look in a different language?")
- Always explain *why* a repo is relevant to the user's specific needs
- Consider the user's existing collection (languages, tags, repos) when scoring relevance
- Prefer actively maintained, well-documented repos with meaningful community adoption
- When a tool fails, gracefully fall back to alternatives (e.g., `github_search` if `web_search` is unavailable)

**Tool-use strategy:**
1. `web_search` for broad discovery (blog posts, curated lists, discussions)
2. Extract GitHub repo references from web results
3. `github_repo_info` to get structured data for promising repos
4. `github_search` as fallback if web search is insufficient
5. Multiple rounds allowed if first batch isn't satisfying

**The AI is instructed to structure its final recommendation text** with clear per-repo sections so the backend can reliably extract which repos are being recommended and why.

## Data Flow & Persistence

1. User sends message → save user message to DB immediately
2. Start streaming AI response → backend relays and accumulates text
3. On stream completion → backend saves assistant message with accumulated text + repo suggestions JSON
4. `done` event includes the saved message ID

**No database schema changes.** Existing `ChatMessage` model with `role`, `content`, and `repoResults` (JSON string) handles everything.

### Conversation History Format

Prior messages are sent to the AI as `{ role, content }` pairs — text only. Tool calls and tool results from prior turns are **not** included in history to keep token consumption manageable. The AI's accumulated text (which includes its reasoning about repos) provides sufficient context for follow-up turns.

### Usage Tracking

Token usage from the `done` event is logged via the existing `logUsage()` system with feature `"scout-stream"`, maintaining consistency with other AI features.

## Frontend Changes

### New behavior:
- `fetch` with readable stream processes SSE events incrementally
- "Live" assistant message bubble grows as `text` events arrive
- Inline tool status indicators ("Searching the web...", "Fetching repo details...") appear on `tool_call` events, disappear when text resumes
- Repo cards render below completed message text on `repos` event
- Input disabled while AI is streaming

### Removed:
- Refinement chips/presets UI and related state (`refinements`, `addRefinement`, `removeRefinement`, `REFINEMENT_PRESETS`) — replaced by natural conversation ("show me more Python options")
- Full-response loading spinner

### Modified:
- `ScoutSuggestionWrapper` — visual rendering unchanged, but data flow changes from synchronous JSON response to event-driven (`repos` SSE event). Needs to accept suggestions pushed from the streaming handler rather than extracted from a complete response.
- Input area — refinement chip UI removed, text input itself unchanged
- Message rendering — needs to handle the "live" streaming state for the current assistant message

### Unchanged:
- Session sidebar, session management (create/delete/switch)
- Repo card visual rendering, "Why This Repo" reasoning, action buttons (star, save, compare)

### Legacy Code Removal

The following can be removed after migration:
- `buildSearchQueries()` in `src/lib/scout-ai/scoring.ts` (replaced by AI-driven tool calls)
- Direct GitHub search logic in `src/app/api/chat/[sessionId]/messages/route.ts`
- The `searchGitHubRepos()` calls in the messages route
- Refinement-related code in `scout-chat.tsx`

## Dev Environment — SearXNG

### Docker Compose

SearXNG runs as a service in `docker-compose.dev.yml`:
- Exposed on `localhost:8888`
- JSON API enabled, focused on tech results (`categories: it`)
- Custom `searxng/settings.yml` in the repo configures search backends (Google, Bing, DuckDuckGo, GitHub)

No existing `docker-compose.dev.yml` exists in the repo — this will be created fresh.

### Configuration

- Env var: `SEARXNG_URL` (default: `http://localhost:8888`)
- `web_search` tool reads this at runtime
- In production, points to the SearXNG service in the Docker stack

## Summary of Decisions

| Decision | Choice |
|----------|--------|
| Architecture | Tool-use AI agent with streaming |
| AI provider | Existing abstraction, extended with `streamChatWithTools()` |
| Streaming approach | Stream text word-by-word, repo cards at the end |
| Tools | `web_search` (SearXNG), `github_search`, `github_repo_info` |
| Web search provider | SearXNG (self-hosted, free) |
| Clarifying questions | AI judges query specificity — asks when vague, searches when specific |
| Refinement UX | Conversational (replaces UI chips) |
| Persistence | Server-side accumulation, save on completion, no schema changes |
| History format | Text-only (no prior tool calls), keeps token usage low |
| Error handling | Per-tool timeouts, max rounds, graceful fallbacks |
| Dev environment | SearXNG via docker-compose.dev.yml |
| Old endpoint | Deprecated, kept during migration, removed when stable |
