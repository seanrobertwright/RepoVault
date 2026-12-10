import { RequestError } from "@/lib/request-error";

/**
 * Typed fetch helper for internal API calls.
 * Handles Content-Type, response status checking, and JSON parsing.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function apiFetch<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...init?.headers },
    ...init,
  });
  if (!res.ok) throw new RequestError(`API error: ${res.status}`, res.status);
  return res.json();
}
