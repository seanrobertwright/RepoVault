import { notFound } from "@tanstack/react-router";

/**
 * For a route's `beforeLoad`: shows the not-found page unless every one of these
 * parts of the address is a number that GitHub could have given an item.
 */
export function requireNumbers(...params: string[]): void {
  if (!params.every((param) => /^[1-9]\d*$/.test(param))) throw notFound();
}
