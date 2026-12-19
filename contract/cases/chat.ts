import { AI_KEYS } from "../harness/ai-keys";
import type { ContractCase } from "../harness/case";
import { SEARXNG_URL } from "../harness/rust-backend";
import type { Stub } from "../harness/upstream";

/**
 * Chats with Scout: the list, making, opening, renaming and deleting a chat, and an answer
 * streamed as server-sent events. Ada has a chat with an answer and an empty one, and Bob
 * has one of his own (see harness/seed.ts).
 */

const ANTHROPIC = "https://api.anthropic.com/v1/messages";

/** Next.js answers everyone with the shared key, and Rust with the user's own. */
const ADAS_KEYS = [AI_KEYS.shared, AI_KEYS.ada];

/** One server-sent event, as Anthropic and OpenAI send them. */
const event = (name: string | null, data: unknown) =>
  `${name === null ? "" : `event: ${name}\n`}data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;

const STREAM_HEADERS = { "content-type": "text/event-stream; charset=utf-8" };

type Block = { text: string } | { tool: string; id: string; input: Record<string, unknown> };

/** One round of an answer from Anthropic's Messages API, streamed. */
function anthropicRound(blocks: Block[], options: { error?: string } = {}): string {
  const stopReason = blocks.some((block) => "tool" in block) ? "tool_use" : "end_turn";
  const parts = [
    event("message_start", {
      type: "message_start",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4-20250514",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 120, output_tokens: 1 },
      },
    }),
  ];
  blocks.forEach((block, index) => {
    if ("text" in block) {
      parts.push(
        event("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }),
        event("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } }),
      );
    } else {
      parts.push(
        event("content_block_start", {
          type: "content_block_start",
          index,
          content_block: { type: "tool_use", id: block.id, name: block.tool, input: {} },
        }),
        event("content_block_delta", {
          type: "content_block_delta",
          index,
          delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) },
        }),
      );
    }
    if (options.error === undefined) parts.push(event("content_block_stop", { type: "content_block_stop", index }));
  });
  if (options.error !== undefined) {
    parts.push(event("error", { type: "error", error: { type: "overloaded_error", message: options.error } }));
    return parts.join("");
  }
  parts.push(
    event("message_delta", {
      type: "message_delta",
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 30 },
    }),
    event("message_stop", { type: "message_stop" }),
  );
  return parts.join("");
}

/**
 * Anthropic answering Ada with this stream, with either key. A stub with `afterTools`
 * answers only the request that sends a tool's result, so it can follow a round of tools.
 */
const anthropic = (stream: string, options: { afterTools?: boolean; bodyIncludes?: string } = {}): Stub[] =>
  ADAS_KEYS.map((key) => ({
    method: "POST",
    url: ANTHROPIC,
    headers: { "x-api-key": key },
    ...(options.afterTools && { bodyIncludes: "tool_result" }),
    ...(options.bodyIncludes !== undefined && { bodyIncludes: options.bodyIncludes }),
    reply: { text: stream, headers: STREAM_HEADERS },
  }));

/** GitHub's answer about acme/alpha, as Scout's github_repo_info tool asks for it. */
const ALPHA_ON_GITHUB: Stub = {
  method: "GET",
  url: "https://api.github.com/repos/acme/alpha",
  reply: {
    json: {
      id: 1001,
      full_name: "acme/alpha",
      name: "alpha",
      owner: { login: "acme" },
      description: "A Rust parser",
      html_url: "https://github.com/acme/alpha",
      language: "Rust",
      stargazers_count: 12,
      forks_count: 3,
      topics: ["parser", "rust"],
      license: { spdx_id: "MIT" },
      open_issues_count: 2,
      pushed_at: "2026-01-02T09:00:00Z",
      created_at: "2025-01-01T09:00:00Z",
      archived: false,
    },
  },
};

/**
 * Where each backend searches the web: Next.js's default SearXNG address, and the one
 * the suite gives the Rust server in `SEARXNG_URL`, which the fake upstream server
 * answers as https.
 */
const SEARCH_ADDRESSES = ["http://localhost:8888", SEARXNG_URL.replace(/^http:/, "https:")];

const STREAM = "/api/chat/chat-ada-empty/messages/stream";
const QUESTION = { content: "Is there a Rust parser?" };

/** Ada and Bob have both given feedback on recommendations. */
const FEEDBACK = [
  `INSERT INTO RecommendationFeedback (id, userId, repoFullName, feedback, createdAt)
   VALUES ('feedback-ada', 'user-ada', 'acme/beta', 'up', '2026-01-01T09:00:00.000+00:00')`,
  `INSERT INTO RecommendationFeedback (id, userId, repoFullName, feedback, createdAt)
   VALUES ('feedback-bob', 'user-bob', 'bobs/gamma', 'down', '2026-01-01T09:00:00.000+00:00')`,
];

/** Both backends' settings name no provider. */
const NO_PROVIDER = [
  "UPDATE AISettings SET provider = 'none', apiKey = ''",
  "UPDATE ai_settings SET provider = 'none', api_key = '' WHERE user_id = 'user-ada'",
];

const toolRound = anthropicRound([
  { text: "Let me look." },
  { tool: "github_repo_info", id: "toolu_1", input: { owner: "acme", repo: "alpha" } },
]);

export const chatCases: ContractCase[] = [
  {
    handler: "GET /api/pages/scout",
    kind: "success",
    name: "says whether Scout can search the web",
    path: "/api/pages/scout",
  },
  { handler: "GET /api/pages/scout", kind: "signed-out", name: "signed out", path: "/api/pages/scout" },
  { handler: "GET /api/pages/scout", kind: "other-user", name: "the same for another user", as: "user-bob", path: "/api/pages/scout" },
  {
    handler: "GET /api/pages/scout",
    kind: "bad-input",
    name: "ignores a parameter",
    path: "/api/pages/scout?webSearch=false",
  },

  {
    handler: "GET /api/chat",
    kind: "success",
    name: "the user's chats, the latest first, with how many messages each has",
    path: "/api/chat",
  },
  { handler: "GET /api/chat", kind: "signed-out", name: "signed out", path: "/api/chat" },
  { handler: "GET /api/chat", kind: "other-user", name: "only the user's own", as: "user-bob", path: "/api/chat" },
  {
    handler: "GET /api/chat",
    kind: "bad-input",
    name: "ignores a parameter naming another user",
    path: "/api/chat?userId=user-bob",
  },

  { handler: "POST /api/chat", kind: "success", name: "with a title", path: "/api/chat", json: { title: "Parsers" } },
  { handler: "POST /api/chat", kind: "success", name: "without a title it is a new chat", path: "/api/chat", json: {} },
  { handler: "POST /api/chat", kind: "signed-out", name: "signed out", path: "/api/chat", json: { title: "Parsers" } },
  {
    handler: "POST /api/chat",
    kind: "other-user",
    name: "ignores a field naming another user",
    path: "/api/chat",
    json: { title: "Parsers", userId: "user-bob" },
  },
  {
    handler: "POST /api/chat",
    kind: "bad-input",
    name: "malformed JSON makes a new chat",
    path: "/api/chat",
    text: "{",
  },
  {
    handler: "POST /api/chat",
    kind: "bad-input",
    name: "a title that is not text",
    path: "/api/chat",
    json: { title: 5 },
  },

  {
    handler: "GET /api/chat/[sessionId]",
    kind: "success",
    name: "the chat with its messages, the oldest first",
    path: "/api/chat/chat-ada",
  },
  {
    handler: "GET /api/chat/[sessionId]",
    kind: "success",
    name: "a chat without messages",
    path: "/api/chat/chat-ada-empty",
  },
  { handler: "GET /api/chat/[sessionId]", kind: "signed-out", name: "signed out", path: "/api/chat/chat-ada" },
  {
    handler: "GET /api/chat/[sessionId]",
    kind: "other-user",
    name: "another user's chat",
    path: "/api/chat/chat-bob",
  },
  {
    handler: "GET /api/chat/[sessionId]",
    kind: "bad-input",
    name: "a chat that doesn't exist",
    path: "/api/chat/chat-missing",
  },

  {
    handler: "PATCH /api/chat/[sessionId]",
    kind: "success",
    name: "renames it",
    path: "/api/chat/chat-ada",
    json: { title: "Parsers in Rust" },
  },
  {
    handler: "PATCH /api/chat/[sessionId]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/chat/chat-ada",
    json: { title: "Parsers in Rust" },
  },
  {
    handler: "PATCH /api/chat/[sessionId]",
    kind: "other-user",
    name: "another user's chat",
    path: "/api/chat/chat-bob",
    json: { title: "Mine now" },
  },
  {
    handler: "PATCH /api/chat/[sessionId]",
    kind: "bad-input",
    name: "a chat that doesn't exist",
    path: "/api/chat/chat-missing",
    json: { title: "Parsers in Rust" },
  },
  {
    handler: "PATCH /api/chat/[sessionId]",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/chat/chat-ada",
    text: "{",
  },

  {
    handler: "DELETE /api/chat/[sessionId]",
    kind: "success",
    name: "deletes it with its messages",
    path: "/api/chat/chat-ada",
  },
  { handler: "DELETE /api/chat/[sessionId]", kind: "signed-out", name: "signed out", path: "/api/chat/chat-ada" },
  {
    handler: "DELETE /api/chat/[sessionId]",
    kind: "other-user",
    name: "another user's chat",
    path: "/api/chat/chat-bob",
  },
  {
    handler: "DELETE /api/chat/[sessionId]",
    kind: "bad-input",
    name: "a chat that doesn't exist",
    path: "/api/chat/chat-missing",
  },

  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "streams an answer that looks a repo up on GitHub, and saves it",
    path: STREAM,
    json: QUESTION,
    upstream: [
      ...anthropic(anthropicRound([{ text: "Try acme/alpha.\n\nIt is a Rust parser." }]), { afterTools: true }),
      ...anthropic(toolRound),
      ALPHA_ON_GITHUB,
    ],
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "searches the web and GitHub",
    path: STREAM,
    json: QUESTION,
    upstream: [
      ...anthropic(anthropicRound([{ text: "Nothing better than what you have." }]), { afterTools: true }),
      ...anthropic(
        anthropicRound([
          { tool: "web_search", id: "toolu_1", input: { query: "rust parser" } },
          { tool: "github_search", id: "toolu_2", input: { query: "parser", language: "Rust", minStars: 10 } },
        ]),
      ),
      ...SEARCH_ADDRESSES.map(
        (address): Stub => ({
          method: "GET",
          url: `${address}/search?q=rust+parser&format=json&categories=it`,
          reply: { json: { results: [{ title: "Parsers", url: "https://example.com/parsers", content: "A list" }] } },
        }),
      ),
      {
        method: "GET",
        url: "https://api.github.com/search/repositories?q=parser+language%3ARust+stars%3A%3E%3D10&sort=stars&order=desc&per_page=15",
        reply: { json: { total_count: 0, items: [] } },
      },
    ],
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "an error part-way keeps what was sent and saves no answer",
    path: STREAM,
    json: QUESTION,
    upstream: anthropic(anthropicRound([{ text: "Try acme" }], { error: "Overloaded" })),
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "stops after ten rounds of tools",
    path: STREAM,
    json: QUESTION,
    upstream: [...anthropic(toolRound), ALPHA_ON_GITHUB],
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "a chat with messages keeps its title",
    path: "/api/chat/chat-ada/messages/stream",
    json: QUESTION,
    upstream: anthropic(anthropicRound([{ text: "acme/alpha is still the one." }])),
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "success",
    name: "no provider",
    path: STREAM,
    json: QUESTION,
    sql: NO_PROVIDER,
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "signed-out",
    name: "signed out",
    path: STREAM,
    json: QUESTION,
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "other-user",
    name: "another user's chat",
    path: "/api/chat/chat-bob/messages/stream",
    json: QUESTION,
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "other-user",
    name: "Scout knows only the user's own repos and feedback",
    path: STREAM,
    json: QUESTION,
    sql: FEEDBACK,
    upstream: anthropic(anthropicRound([{ text: "You like acme/beta." }]), {
      bodyIncludes:
        "The user's repository collection includes 2 repos. Top languages: Rust. Common topics: rust.\\n\\nThe user has given feedback on repos: acme/beta (up).",
    }),
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "bad-input",
    name: "no content",
    path: STREAM,
    json: { content: "  " },
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "bad-input",
    name: "malformed JSON",
    path: STREAM,
    text: "{",
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "bad-input",
    name: "a chat that doesn't exist",
    path: "/api/chat/chat-missing/messages/stream",
    json: QUESTION,
  },
  {
    handler: "POST /api/chat/[sessionId]/messages/stream",
    kind: "bad-input",
    name: "without a GitHub token",
    path: STREAM,
    json: QUESTION,
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
  },
];
