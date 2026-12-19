import { AI_KEYS } from "../harness/ai-keys";
import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";
import { rateLimited } from "./github-stubs";

// The trending page: GitHub's trending repos, the ones the user's AI provider recommends
// from them, and the rest ranked by how well they match the user's repos and tags.
//
// Both backends keep each user's answer for five minutes, and every case here asks with
// refresh=true, so that no case gets an answer that an earlier one left. trending.test.ts
// shows the cache itself, and github.test.ts a token that GitHub refuses with a 401.

/** A repo as GitHub's repository search lists it. */
const found = (
  id: number,
  owner: string,
  name: string,
  language: string | null,
  stars: number,
  topics: string[],
  pushedAt = "2020-01-01T00:00:00Z",
): Json => ({
  id,
  name,
  full_name: `${owner}/${name}`,
  owner: { login: owner },
  description: `About ${name}`,
  html_url: `https://github.com/${owner}/${name}`,
  homepage: null,
  language,
  stargazers_count: stars,
  forks_count: Math.floor(stars / 10),
  open_issues_count: 1,
  archived: false,
  fork: false,
  pushed_at: pushedAt,
  topics,
});

/**
 * GitHub's trending repos, most stars first. Ada's repos are in Rust and one has her tag
 * "rust"; Bob's has his tag "bob". One was pushed to in the future, so it always counts
 * as recently active.
 */
const TRENDING = [
  found(2001, "rustacean", "fastparse", "Rust", 15_000, ["parser", "rust"]),
  found(2002, "webfolk", "dismissme", "Go", 2_500, ["web"]),
  found(2003, "pyfolk", "snake", "Python", 1_200, ["cli", "bob"]),
  found(2004, "rustacean", "tinyhttp", "Rust", 800, []),
  found(2005, "tsfolk", "newthing", "TypeScript", 600, ["rust"], "2999-01-01T00:00:00Z"),
  found(2006, "cfolk", "oldie", "C", 300, []),
  found(2007, "nolang", "docs", null, 120, []),
  found(2008, "rustacean", "macros", "Rust", 60, ["rust", "macros"]),
];

/** The day `days` before today, as the search's `created:>` qualifier names it. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().split("T")[0];
}

/** GitHub's repository search for the trending repos, answered with `reply`. */
export const search = (
  { days = 7, language, perPage = 50 }: { days?: number; language?: string; perPage?: number },
  reply: Stub["reply"] = { json: { total_count: TRENDING.length, incomplete_results: false, items: TRENDING } },
): Stub => {
  const query = `created:>${daysAgo(days)} stars:>50${language ? ` language:${language}` : ""}`;
  return {
    method: "GET",
    url: `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${perPage}`,
    reply,
  };
};

/** The recommendations as an AI provider writes them: in a code fence, with one repo that isn't trending. */
const RECOMMENDATIONS = [
  "```json",
  JSON.stringify({
    recommendations: [
      { fullName: "rustacean/macros", reason: "You keep Rust parsers, and this writes them for you." },
      { fullName: "made-up/elsewhere", reason: "Not in the list." },
      { fullName: "pyfolk/snake", reason: "" },
    ],
  }),
  "```",
].join("\n");

/** Anthropic's answer to a request made with this key. */
export const anthropic = (key: string, text = RECOMMENDATIONS, status = 200): Stub => ({
  method: "POST",
  url: "https://api.anthropic.com/v1/messages",
  headers: { "x-api-key": key },
  bodyIncludes: "TRENDING REPOSITORIES TO CHOOSE FROM",
  reply:
    status === 200
      ? {
          json: {
            id: "msg_1",
            type: "message",
            role: "assistant",
            model: "claude-sonnet-4-20250514",
            content: [{ type: "text", text }],
            stop_reason: "end_turn",
            usage: { input_tokens: 900, output_tokens: 120 },
          },
        }
      : { status, json: { type: "error", error: { type: "api_error", message: "Overloaded" } } },
});

/** Next.js asks with the key that everyone shared, and Rust with Ada's own. */
export const ADAS_PROVIDER = [anthropic(AI_KEYS.shared), anthropic(AI_KEYS.ada)];

/** Bob's own server, which Rust asks for him. */
export const BOBS_SERVER: Stub = {
  method: "POST",
  url: "https://llm.bob.example/v1/chat/completions",
  headers: { authorization: `Bearer ${AI_KEYS.bob}` },
  bodyIncludes: "TRENDING REPOSITORIES TO CHOOSE FROM",
  reply: {
    json: {
      id: "chatcmpl-1",
      object: "chat.completion",
      model: "gpt-4o-mini",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: JSON.stringify({
              recommendations: [{ fullName: "pyfolk/snake", reason: "It has your tag bob." }],
            }),
          },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 700, completion_tokens: 40, total_tokens: 740 },
    },
  },
};

const dismissalOf = (id: string, userId: string, repoFullName: string) =>
  `INSERT INTO DismissedRepo (id, userId, repoFullName, createdAt)
   VALUES ('${id}', '${userId}', '${repoFullName}', '2026-01-01T09:00:00.000+00:00')`;
const feedbackOf = (id: string, userId: string, repoFullName: string, feedback: string) =>
  `INSERT INTO RecommendationFeedback (id, userId, repoFullName, feedback, createdAt)
   VALUES ('${id}', '${userId}', '${repoFullName}', '${feedback}', '2026-01-01T09:00:00.000+00:00')`;

/** Ada has no AI provider, in the settings that each backend reads. */
const ADA_HAS_NO_AI = [
  "UPDATE AISettings SET provider = 'none', apiKey = '' WHERE id = 1",
  "UPDATE ai_settings SET provider = 'none', api_key = '' WHERE user_id = 'user-ada'",
];

const ASK = "/api/trending?window=week&sort=personalized&refresh=true&limit=10&recommendedLimit=5";

export const trendingCases: ContractCase[] = [
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "the AI's recommendations first, filled up by relevance, then the trending repos left",
    path: `${ASK}&recentlyViewed=acme%2Falpha`,
    upstream: [search({}), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "a language and a day",
    path: "/api/trending?window=day&language=Rust&sort=trending&refresh=true&limit=5&recommendedLimit=5",
    upstream: [search({ days: 1, language: "Rust" }), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "a month, with the most trending repos",
    path: "/api/trending?window=month&refresh=true&limit=100&recommendedLimit=5",
    upstream: [search({ days: 30, perPage: 100 }), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "dismissed repos are left out and feedback changes the ranking",
    sql: [
      dismissalOf("dismissed-macros", "user-ada", "rustacean/macros"),
      dismissalOf("dismissed-web", "user-ada", "webfolk/dismissme"),
      feedbackOf("feedback-oldie", "user-ada", "cfolk/oldie", "up"),
      feedbackOf("feedback-tinyhttp", "user-ada", "rustacean/tinyhttp", "down"),
    ],
    path: ASK,
    upstream: [search({}), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "without an AI provider, ranked by relevance",
    sql: ADA_HAS_NO_AI,
    path: ASK,
    upstream: [search({})],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "an AI provider that fails, ranked by relevance",
    path: ASK,
    upstream: [search({}), anthropic(AI_KEYS.shared, "", 500), anthropic(AI_KEYS.ada, "", 500)],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "past the daily AI limit, ranked by relevance",
    // Ada spent 12 cents in the last day (see harness/seed.ts).
    sql: ["UPDATE UserSettings SET aiDailyCapCents = 10 WHERE userId = 'user-ada'"],
    path: ASK,
    upstream: [search({}), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "success",
    name: "GitHub's search rate limit",
    path: ASK,
    upstream: [rateLimited(search({}).url.replace("https://api.github.com", ""))],
  },
  { handler: "GET /api/trending", kind: "signed-out", name: "signed out", path: ASK },
  {
    handler: "GET /api/trending",
    kind: "other-user",
    name: "another user's repos, tags, feedback and dismissals",
    as: "user-bob",
    sql: [
      dismissalOf("dismissed-ada-snake", "user-ada", "pyfolk/snake"),
      feedbackOf("feedback-ada-macros", "user-ada", "rustacean/macros", "down"),
    ],
    path: ASK,
    upstream: [search({}), anthropic(AI_KEYS.shared), BOBS_SERVER],
  },
  {
    handler: "GET /api/trending",
    kind: "other-user",
    name: "another user's tag on the user's own repo isn't one of their interests",
    as: "user-bob",
    // Ada's tag "rust" on Bob's repo. Ranked without AI, in the settings that each backend
    // reads, so each reason shows the tags used.
    sql: [
      "INSERT INTO RepoTag (id, repoId, tagId) VALUES ('label-bob-rust', 'repo-bob', 'tag-rust')",
      "UPDATE AISettings SET provider = 'none', apiKey = '' WHERE id = 1",
      "UPDATE ai_settings SET provider = 'none', api_key = '' WHERE user_id = 'user-bob'",
    ],
    path: ASK,
    upstream: [search({})],
  },
  {
    handler: "GET /api/trending",
    kind: "bad-input",
    name: "a window that isn't day, week or month",
    path: "/api/trending?window=year&refresh=true",
  },
  {
    handler: "GET /api/trending",
    kind: "bad-input",
    name: "a limit that isn't a number",
    path: "/api/trending?window=week&refresh=true&limit=lots&recommendedLimit=5",
    upstream: [search({}), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "bad-input",
    name: "a sort that isn't personalized or trending",
    path: "/api/trending?window=week&sort=random&refresh=true&limit=10&recommendedLimit=5",
    upstream: [search({}), ...ADAS_PROVIDER],
  },
  {
    handler: "GET /api/trending",
    kind: "bad-input",
    name: "a user without a GitHub token",
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
    path: ASK,
  },
];

