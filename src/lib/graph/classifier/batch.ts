/**
 * Batch sizing + Python-agent invocation.
 *
 * `chunkCommits(items, 20)` enforces the 20-commit-per-request boundary
 * established in Plan 17-01 (matches /api/classify-commits batch contract).
 *
 * `invokePythonAgent` fails fast when PYTHON_AGENT_URL is missing (Research
 * Pitfall 8) — no silent fallback to localhost, no retry (the Python-side
 * retry-once-on-parse-error is already in place from Plan 17-01).
 */
import type {
  ClassifyRequest,
  ClassifyResponse,
  CommitInput,
} from "./types";

export function chunkCommits<T>(items: T[], size = 20): T[][] {
  if (items.length === 0) return [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function invokePythonAgent(
  commits: CommitInput[],
  includeExplanation: boolean
): Promise<ClassifyResponse> {
  const base = process.env.PYTHON_AGENT_URL;
  if (!base) throw new Error("PYTHON_AGENT_URL is required");
  const body: ClassifyRequest = { commits, includeExplanation };
  const res = await fetch(`${base}/api/classify-commits`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`classify-commits ${res.status}: ${text}`);
  }
  return (await res.json()) as ClassifyResponse;
}
