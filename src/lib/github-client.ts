import { Octokit } from "octokit";
import { throttling } from "@octokit/plugin-throttling";
import { retry } from "@octokit/plugin-retry";
import type { Endpoints } from "@octokit/types";

const ThrottledOctokit = Octokit.plugin(throttling, retry);

const REQUEST_TIMEOUT_SECONDS = 30;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

/**
 * Sends one request that carries the user's token, with a time limit that covers
 * reading the whole answer. The limit doesn't include waiting for a rate limit.
 *
 * Redirects are never followed automatically. GitHub redirects requests for a
 * renamed repo to its new address on the same site, and only that one step is
 * taken with the token. Any other redirect is an error, unless the caller asked
 * for it with `request: { redirect: "manual" }`. That caller gets GitHub's
 * answer and must use its `location` header without the token.
 */
export async function fetchFromGitHub(url: string, init: RequestInit = {}): Promise<Response> {
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_SECONDS * 1000);
  const send = async (target: string) => {
    const response = await fetch(target, { ...init, redirect: "manual", signal });
    // Octokit takes an answer that stops halfway for an empty one, so read it all here.
    await response.clone().arrayBuffer();
    return response;
  };

  try {
    let response = await send(url);
    const newAddress = addressOnSameSite(response, url, init.method);
    if (newAddress) response = await send(newAddress);
    if (response.status === 401) await forgetRefusedToken(init.headers);
    if (REDIRECT_STATUSES.includes(response.status) && init.redirect !== "manual") {
      throw finalError("GitHub redirected the request to an address that isn't allowed");
    }
    return response;
  } catch (error) {
    if (signal.aborted) {
      throw finalError(`GitHub didn't answer within ${REQUEST_TIMEOUT_SECONDS} seconds`);
    }
    throw error;
  }
}

/**
 * GitHub answers `401` when the token was revoked or has expired. It is forgotten, so
 * that the user is asked to sign in with GitHub again. Only the token stops working:
 * the user stays signed in to RepoVault.
 */
async function forgetRefusedToken(headers: RequestInit["headers"]): Promise<void> {
  const authorization = new Headers(headers).get("authorization");
  const token = authorization?.replace(/^(token|bearer)\s+/i, "").trim();
  if (!token) return;
  // Loaded here, so that code which never meets a 401 doesn't load the database.
  const { forgetGitHubToken } = await import("@/lib/auth");
  await forgetGitHubToken(token);
}

/** Where to send the same request again, if GitHub moved it within its own site. */
function addressOnSameSite(response: Response, url: string, method = "GET"): string | null {
  const location = response.headers.get("location");
  if (!location || !REDIRECT_STATUSES.includes(response.status)) return null;
  // Only 307 and 308 say that a write may be sent again unchanged.
  if (method !== "GET" && method !== "HEAD" && ![307, 308].includes(response.status)) return null;
  const target = new URL(location, url);
  return target.origin === new URL(url).origin ? target.href : null;
}

/**
 * An error that Octokit passes on without trying again, which it does only for
 * this name. After a timeout, GitHub may already have made the change.
 */
function finalError(message: string): Error {
  return Object.assign(new Error(message), { name: "AbortError" });
}

export function createGitHubClient(token: string) {
  return new ThrottledOctokit({
    auth: token,
    request: { fetch: fetchFromGitHub },
    throttle: {
      onRateLimit: (retryAfter: number, options: object, octokit: unknown, retryCount: number) => {
        if (retryCount < 2) return true;
        return false;
      },
      onSecondaryRateLimit: (retryAfter: number, options: object, octokit: unknown, retryCount: number) => {
        if (retryCount < 1) return true;
        return false;
      },
    },
  });
}

export type { Octokit };
export type { Endpoints };
