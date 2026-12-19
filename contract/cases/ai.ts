import { AI_KEYS } from "../harness/ai-keys";
import type { ContractCase } from "../harness/case";
import type { Stub } from "../harness/upstream";

/**
 * Each user's AI settings, usage, daily spend, single answers and AI search. Ada and Bob
 * have different keys, providers, daily limits and embeddings (see harness/seed.ts).
 */

const ANTHROPIC = "https://api.anthropic.com/v1/messages";

/** Anthropic's answer to a request made with this key. */
const anthropic = (key: string, text = "alpha is a Rust parser."): Stub => ({
  method: "POST",
  url: ANTHROPIC,
  headers: { "x-api-key": key },
  reply: {
    json: {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-4-20250514",
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      usage: { input_tokens: 120, output_tokens: 30 },
    },
  },
});

/** An OpenAI-compatible server's answer to a request made with this key. */
const openAi = (url: string, key: string, model: string, text: string): Stub => ({
  method: "POST",
  url,
  headers: { authorization: `Bearer ${key}` },
  reply: {
    json: {
      id: "chatcmpl-1",
      object: "chat.completion",
      model,
      choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
      usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
    },
  },
});

const QUESTION = {
  feature: "connectionTest",
  messages: [
    { role: "system", content: "Answer in one sentence." },
    { role: "user", content: "What is acme/alpha?" },
  ],
  options: { maxTokens: 50, temperature: 0 },
};

const SEARCH = { query: "a Rust parser" };

/** The query's embedding, as a provider answers when asked for one. */
const QUERY_EMBEDDING = "[1, 0, 0, 0]";

/** Ada's provider answering with the query's embedding, with her key. */
const ADAS_EMBEDDING = [{ ...anthropic(AI_KEYS.ada, QUERY_EMBEDDING), bodyIncludes: "a Rust parser" }];

/** Bob without a key of his own, on OpenRouter, whose key the server offers everyone. */
const BOB_ON_THE_DEFAULT_KEY = `UPDATE ai_settings SET provider = 'openrouter', api_key = '',
  model = 'openai/gpt-4o-mini', endpoint_url = 'https://openrouter.ai/api/v1' WHERE user_id = 'user-bob'`;

export const aiCases: ContractCase[] = [
  {
    handler: "GET /api/settings/ai",
    kind: "success",
    name: "the user's own choices, without the key",
    path: "/api/settings/ai",
  },
  {
    handler: "GET /api/settings/ai",
    kind: "success",
    name: "moved from the Gemini CLI and asked for a key",
    sql: [
      `UPDATE ai_settings SET provider = 'gemini', model = 'gemini-2.5-flash', api_key = '',
         moved_from_gemini_cli = 1 WHERE user_id = 'user-ada'`,
    ],
    path: "/api/settings/ai",
  },
  {
    handler: "GET /api/settings/ai",
    kind: "success",
    name: "no key of their own, and a default key from the environment",
    as: "user-bob",
    sql: [BOB_ON_THE_DEFAULT_KEY],
    path: "/api/settings/ai",
  },
  { handler: "GET /api/settings/ai", kind: "signed-out", name: "signed out", path: "/api/settings/ai" },
  {
    handler: "GET /api/settings/ai",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/settings/ai",
  },
  {
    handler: "GET /api/settings/ai",
    kind: "other-user",
    name: "a user who saved nothing has no provider and no key",
    as: "user-bob",
    sql: ["DELETE FROM ai_settings WHERE user_id = 'user-bob'"],
    path: "/api/settings/ai",
  },
  {
    handler: "GET /api/settings/ai",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/settings/ai?userId=user-bob",
  },

  {
    handler: "PUT /api/settings/ai",
    kind: "success",
    name: "with every field",
    path: "/api/settings/ai",
    json: {
      provider: "openrouter",
      apiKey: "ada-openrouter-key",
      model: "openai/gpt-4o",
      endpointUrl: "https://openrouter.ai/api/v1",
      features: { prSummary: false, codeReview: true },
    },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "success",
    name: "keeps the saved key when none is sent",
    path: "/api/settings/ai",
    json: { model: "claude-haiku-4-20250506" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "success",
    name: "an empty key removes the saved one",
    path: "/api/settings/ai",
    json: { apiKey: "" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "success",
    name: "a local server on this computer",
    path: "/api/settings/ai",
    json: { provider: "local", model: "llama3.1", endpointUrl: "http://localhost:11434/v1" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "success",
    name: "Gemini with an API key",
    path: "/api/settings/ai",
    json: { provider: "gemini", apiKey: "ada-gemini-key", model: "gemini-2.5-flash" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "signed-out",
    name: "signed out",
    path: "/api/settings/ai",
    json: { model: "claude-haiku-4-20250506" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "other-user",
    name: "changes only the user's own settings",
    as: "user-bob",
    path: "/api/settings/ai",
    json: { model: "gpt-4o", apiKey: "bob-new-key" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "other-user",
    name: "a user who saved nothing gets settings of their own",
    as: "user-bob",
    sql: ["DELETE FROM ai_settings WHERE user_id = 'user-bob'"],
    path: "/api/settings/ai",
    json: { provider: "openai-compat", model: "gpt-4o-mini" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "other-user",
    name: "ignores a field naming another user",
    path: "/api/settings/ai",
    json: { userId: "user-bob", model: "claude-haiku-4-20250506" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "bad-input",
    name: "an unknown provider",
    path: "/api/settings/ai",
    json: { provider: "made-up" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "bad-input",
    name: "the Gemini CLI provider, which is gone",
    path: "/api/settings/ai",
    json: { provider: "gemini-cli" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "bad-input",
    name: "an http address on another computer",
    path: "/api/settings/ai",
    json: { endpointUrl: "http://llm.example.com/v1" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "bad-input",
    name: "an address that is not a URL",
    path: "/api/settings/ai",
    json: { endpointUrl: "llm.example.com" },
  },
  {
    handler: "PUT /api/settings/ai",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/settings/ai",
    text: "{",
  },

  {
    handler: "GET /api/settings/ai/usage",
    kind: "success",
    name: "the user's calls, newest first, with totals",
    path: "/api/settings/ai/usage",
  },
  {
    handler: "GET /api/settings/ai/usage",
    kind: "success",
    name: "between two dates",
    path: "/api/settings/ai/usage?startDate=2025-12-31T00:00:00.000Z&endDate=2026-01-02T00:00:00.000Z",
  },
  { handler: "GET /api/settings/ai/usage", kind: "signed-out", name: "signed out", path: "/api/settings/ai/usage" },
  {
    handler: "GET /api/settings/ai/usage",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/settings/ai/usage",
  },
  {
    handler: "GET /api/settings/ai/usage",
    kind: "bad-input",
    name: "a start that is not a date",
    path: "/api/settings/ai/usage?startDate=soon",
  },

  { handler: "GET /api/ai/spend", kind: "success", name: "today's spend and the user's limit", path: "/api/ai/spend" },
  {
    handler: "GET /api/ai/spend",
    kind: "success",
    name: "no calls today and the default limit",
    as: "user-bob",
    sql: ["DELETE FROM UserSettings WHERE userId = 'user-bob'", "DELETE FROM ai_usage WHERE user_id = 'user-bob'"],
    path: "/api/ai/spend",
  },
  { handler: "GET /api/ai/spend", kind: "signed-out", name: "signed out", path: "/api/ai/spend" },
  {
    handler: "GET /api/ai/spend",
    kind: "other-user",
    name: "another user's spend and limit",
    as: "user-bob",
    path: "/api/ai/spend",
  },
  {
    handler: "GET /api/ai/spend",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/ai/spend?userId=user-bob",
  },

  {
    handler: "POST /api/ai/chat",
    kind: "success",
    name: "answers with the user's own key and records the call",
    path: "/api/ai/chat",
    json: QUESTION,
    upstream: [anthropic(AI_KEYS.ada)],
  },
  {
    handler: "POST /api/ai/chat",
    kind: "success",
    name: "the default key from the environment, recorded to the caller",
    as: "user-bob",
    sql: [BOB_ON_THE_DEFAULT_KEY],
    path: "/api/ai/chat",
    json: QUESTION,
    upstream: [
      openAi(
        "https://openrouter.ai/api/v1/chat/completions",
        AI_KEYS.openRouterDefault,
        "openai/gpt-4o-mini",
        "alpha is a Rust parser.",
      ),
    ],
  },
  {
    handler: "POST /api/ai/chat",
    kind: "success",
    name: "the provider is rate limiting",
    path: "/api/ai/chat",
    json: QUESTION,
    upstream: [AI_KEYS.ada].map((key) => ({
      method: "POST",
      url: ANTHROPIC,
      headers: { "x-api-key": key },
      reply: {
        status: 429,
        headers: { "retry-after": "0" },
        json: { type: "error", error: { type: "rate_limit_error", message: "Slow down" } },
      },
    })),
  },
  { handler: "POST /api/ai/chat", kind: "signed-out", name: "signed out", path: "/api/ai/chat", json: QUESTION },
  {
    handler: "POST /api/ai/chat",
    kind: "other-user",
    name: "answers with the user's own address and key",
    as: "user-bob",
    path: "/api/ai/chat",
    json: QUESTION,
    upstream: [
      openAi("https://llm.bob.example/v1/chat/completions", AI_KEYS.bob, "gpt-4o-mini", "Bob's server says hi."),
    ],
  },
  {
    handler: "POST /api/ai/chat",
    kind: "other-user",
    name: "a user who saved nothing has no provider",
    as: "user-bob",
    sql: ["DELETE FROM ai_settings WHERE user_id = 'user-bob'"],
    path: "/api/ai/chat",
    json: QUESTION,
    upstream: [],
  },
  {
    handler: "POST /api/ai/chat",
    kind: "bad-input",
    name: "no messages",
    path: "/api/ai/chat",
    json: { feature: "connectionTest", messages: [] },
  },
  {
    handler: "POST /api/ai/chat",
    kind: "bad-input",
    name: "a feature the user turned off",
    path: "/api/ai/chat",
    json: { ...QUESTION, feature: "codeReview" },
  },
  {
    handler: "POST /api/ai/chat",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/ai/chat",
    text: "{",
  },
  {
    handler: "POST /api/ai/search",
    kind: "success",
    name: "the user's closest content first, with the call recorded",
    path: "/api/ai/search",
    json: SEARCH,
    upstream: ADAS_EMBEDDING,
  },
  {
    handler: "POST /api/ai/search",
    kind: "success",
    name: "only one repo's READMEs",
    path: "/api/ai/search",
    json: { ...SEARCH, repoFullName: "acme/alpha", contentType: "readme" },
    upstream: ADAS_EMBEDDING,
  },
  {
    handler: "POST /api/ai/search",
    kind: "success",
    name: "the default key from the environment, recorded to the caller",
    as: "user-bob",
    sql: [BOB_ON_THE_DEFAULT_KEY],
    path: "/api/ai/search",
    json: SEARCH,
    upstream: [
      openAi(
        "https://openrouter.ai/api/v1/chat/completions",
        AI_KEYS.openRouterDefault,
        "openai/gpt-4o-mini",
        QUERY_EMBEDDING,
      ),
    ],
  },
  {
    handler: "POST /api/ai/search",
    kind: "success",
    name: "the provider is rate limiting",
    path: "/api/ai/search",
    json: SEARCH,
    upstream: [AI_KEYS.ada].map((key) => ({
      method: "POST",
      url: ANTHROPIC,
      headers: { "x-api-key": key },
      reply: {
        status: 429,
        headers: { "retry-after": "0" },
        json: { type: "error", error: { type: "rate_limit_error", message: "Slow down" } },
      },
    })),
  },
  { handler: "POST /api/ai/search", kind: "signed-out", name: "signed out", path: "/api/ai/search", json: SEARCH },
  {
    handler: "POST /api/ai/search",
    kind: "other-user",
    name: "two users with the same repo each see their own",
    as: "user-bob",
    path: "/api/ai/search",
    json: { ...SEARCH, repoFullName: "acme/alpha" },
    upstream: [
      openAi("https://llm.bob.example/v1/chat/completions", AI_KEYS.bob, "gpt-4o-mini", QUERY_EMBEDDING),
    ],
  },
  {
    handler: "POST /api/ai/search",
    kind: "other-user",
    name: "a user who saved nothing has no provider",
    as: "user-bob",
    sql: ["DELETE FROM ai_settings WHERE user_id = 'user-bob'"],
    path: "/api/ai/search",
    json: SEARCH,
    upstream: [],
  },
  {
    handler: "POST /api/ai/search",
    kind: "bad-input",
    name: "no query",
    path: "/api/ai/search",
    json: { repoFullName: "acme/alpha" },
  },
  {
    handler: "POST /api/ai/search",
    kind: "bad-input",
    name: "an answer that is not a list of numbers",
    path: "/api/ai/search",
    json: SEARCH,
    upstream: [anthropic(AI_KEYS.ada, "I can't do that.")],
  },
  {
    handler: "POST /api/ai/search",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/ai/search",
    text: "{",
  },

  // The suite's server has no allowlist, so the providers that run a program on its computer
  // are off and say why. No program is looked for or started, so no case depends on what the
  // computer running the suite has installed.
  {
    handler: "GET /api/ai/cli-status",
    kind: "success",
    name: "with an empty allowlist each program's provider is off and says why",
    path: "/api/ai/cli-status",
  },
  {
    handler: "GET /api/ai/cli-status",
    kind: "success",
    name: "checked again with several people on the allowlist, still off",
    sql: [
      "INSERT INTO allowlist_entry (entry, github_id) VALUES ('101', '101')",
      "INSERT INTO allowlist_entry (entry, github_id) VALUES ('bob', '102')",
    ],
    path: "/api/ai/cli-status?refresh=true",
  },
  { handler: "GET /api/ai/cli-status", kind: "signed-out", name: "signed out", path: "/api/ai/cli-status" },
  {
    handler: "GET /api/ai/cli-status",
    kind: "other-user",
    name: "another user gets the same answer, about the server's computer",
    as: "user-bob",
    path: "/api/ai/cli-status",
  },
  {
    handler: "GET /api/ai/cli-status",
    kind: "bad-input",
    name: "a refresh that is neither true nor false",
    path: "/api/ai/cli-status?refresh=yes",
  },
];
