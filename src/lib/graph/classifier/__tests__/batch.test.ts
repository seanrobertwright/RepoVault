// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  chunkCommits,
  invokePythonAgent,
} from "@/lib/graph/classifier/batch";
import type { CommitInput } from "@/lib/graph/classifier/types";

const ORIGINAL_ENV = process.env.PYTHON_AGENT_URL;

function fakeInput(sha: string): CommitInput {
  return {
    sha,
    message: `msg ${sha}`,
    diffSummary: { files: [], truncatedFiles: null },
  };
}

beforeEach(() => {
  process.env.PYTHON_AGENT_URL = "http://localhost:9999";
});

afterEach(() => {
  process.env.PYTHON_AGENT_URL = ORIGINAL_ENV;
  delete process.env.PYTHON_AGENT_TIMEOUT_MS;
  vi.restoreAllMocks();
});

describe("chunkCommits", () => {
  it("chunks 45 items into [20, 20, 5]", () => {
    const items = Array.from({ length: 45 }, (_, i) => i);
    const chunks = chunkCommits(items, 20);
    expect(chunks.map((c) => c.length)).toEqual([20, 20, 5]);
  });

  it("returns [] for empty input", () => {
    expect(chunkCommits([], 20)).toEqual([]);
  });

  it("chunks 5 items into a single chunk of 5", () => {
    const items = [1, 2, 3, 4, 5];
    expect(chunkCommits(items, 20)).toEqual([[1, 2, 3, 4, 5]]);
  });

  it("chunks exactly 20 into one chunk", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const chunks = chunkCommits(items, 20);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(20);
  });
});

describe("invokePythonAgent", () => {
  it("POSTs to PYTHON_AGENT_URL/api/classify-commits with correct body", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          { sha: "a", type: "feat", domains: [], explanation: null },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const inputs = [fakeInput("a")];
    const resp = await invokePythonAgent(inputs, false);
    expect(resp.results[0].sha).toBe("a");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:9999/api/classify-commits");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);
    expect(body.commits).toHaveLength(1);
    expect(body.includeExplanation).toBe(false);
  });

  it("throws when PYTHON_AGENT_URL is missing", async () => {
    delete process.env.PYTHON_AGENT_URL;
    await expect(invokePythonAgent([fakeInput("a")], false)).rejects.toThrow(
      "PYTHON_AGENT_URL is required"
    );
  });

  it("throws on 502 response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      text: async () => "bad gateway",
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(invokePythonAgent([fakeInput("a")], false)).rejects.toThrow(
      /classify-commits 502/
    );
  });

  it("aborts a hung agent fetch via AbortSignal.timeout (COST-04c)", async () => {
    // A short timeout so the test doesn't wait the 60s production default.
    process.env.PYTHON_AGENT_TIMEOUT_MS = "20";

    let capturedSignal: unknown;
    const fetchMock = vi.fn().mockImplementation((_url, init) => {
      capturedSignal = init?.signal;
      return new Promise((_resolve, reject) => {
        if (init?.signal) {
          // Real hang: only settle when the AbortSignal fires.
          init.signal.addEventListener("abort", () =>
            reject(
              (init.signal.reason as Error) ?? new Error("aborted")
            )
          );
        } else {
          // Before COST-04c there is no signal — reject immediately so the test
          // fails fast on the signal-instance assertion instead of hanging.
          reject(new Error("no-abort-signal-wired"));
        }
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      invokePythonAgent([fakeInput("a")], false)
    ).rejects.toThrow();
    // Proves the fetch was given a timeout AbortSignal (not left to hang).
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
  });
});
