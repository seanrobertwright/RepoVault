import { notFound } from "@tanstack/react-router";
import { parseItemNumber } from "@/lib/item-number";

/**
 * For a route's `beforeLoad`: shows the not-found page unless every one of these
 * parts of the address is a number that GitHub could have given an item.
 */
export function requireNumbers(...params: string[]): void {
  if (params.some((param) => parseItemNumber(param) === null)) throw notFound();
}
