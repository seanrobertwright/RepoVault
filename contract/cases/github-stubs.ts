import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// GitHub's answers that the cases of several areas need.

/** GitHub answers `method path` with `json`. */
export const answer = (
  method: string,
  path: string,
  json: Json,
  rest: { status?: number; headers?: Record<string, string> } = {},
): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { json, ...rest },
});

/** GitHub answers `GET path` with `json`. */
export const github = (path: string, json: Json, headers?: Record<string, string>): Stub =>
  answer("GET", path, json, headers && { headers });

/** What GitHub says about something that doesn't exist, or that the user may not see. */
export const hidden = (path: string, method = "GET"): Stub =>
  answer(method, path, { message: "Not Found" }, { status: 404 });

/** GitHub refuses, without a rate limit. */
export const refused = (path: string, method = "GET"): Stub =>
  answer(method, path, { message: "Resource not accessible by integration" }, { status: 403 });

/** GitHub no longer accepts the user's token. */
export const tokenRefused = (path: string, method = "GET"): Stub =>
  answer(method, path, { message: "Bad credentials" }, { status: 401 });

/**
 * GitHub's primary rate limit, with a reset that has passed. A client that waits for the
 * reset asks again at once, and gets the same answer.
 */
export const rateLimited = (path: string, method = "GET"): Stub =>
  answer(
    method,
    path,
    { message: "API rate limit exceeded for user ID 101." },
    { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000" } },
  );

/** A link to the next page, as GitHub sends it. */
export const nextPage = (path: string) => ({ link: `<https://api.github.com${path}>; rel="next"` });

/** A GraphQL query whose text includes `marker`, answered with `json`. */
export const graphql = (marker: string, json: Json, status = 200): Stub => ({
  method: "POST",
  url: "https://api.github.com/graphql",
  bodyIncludes: marker,
  reply: { status, json },
});
