/**
 * The `origin` header a browser on the page `origin` sends with a request: one with
 * every request that changes something, and none with a `GET`.
 */
export const originHeader = (method: string, origin: string): Record<string, string> =>
  method.toUpperCase() === "GET" ? {} : { origin };
