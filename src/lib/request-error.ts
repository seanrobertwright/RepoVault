import type { ErrorBody } from "@/generated/api-types";

/**
 * Our API refused a request. `status` is the HTTP status it answered with, and `code`
 * the `error` of its JSON body, such as `github_reauth_required`, when it has one.
 */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/**
 * The `error` of a refused request's JSON body, or `fallback` when the body has none or
 * is not JSON.
 */
export async function refusalMessage(res: Response, fallback: string): Promise<string> {
  const body: Partial<ErrorBody> = await res.json().catch(() => ({}));
  return body.error || fallback;
}
