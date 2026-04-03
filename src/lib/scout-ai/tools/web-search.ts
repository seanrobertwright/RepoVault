import type { WebSearchResult, ToolResult } from "./types";

const SEARXNG_URL = process.env.SEARXNG_URL || "http://localhost:8888";
const TIMEOUT_MS = 10_000;

export async function webSearch(
  query: string,
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    const url = new URL("/search", SEARXNG_URL);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("categories", "it");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    if (signal) {
      signal.addEventListener("abort", () => controller.abort());
    }

    const res = await fetch(url.toString(), {
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `SearXNG returned ${res.status}` };
    }

    const json = await res.json();
    const results: WebSearchResult[] = (json.results || [])
      .slice(0, 10)
      .map((r: { title?: string; url?: string; content?: string }) => ({
        title: r.title || "",
        url: r.url || "",
        snippet: r.content || "",
      }));

    return { success: true, data: results };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "Web search timed out" };
    }
    return {
      success: false,
      error: `Web search failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
