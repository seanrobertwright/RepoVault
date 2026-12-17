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
