/** Our API refused a request. `status` is the HTTP status it answered with. */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
