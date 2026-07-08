// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Mock the async fs API that readCodexAuth() uses so the auth.json branch is
// deterministic regardless of the developer's real ~/.codex/auth.json.
vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
}));

import { readFile } from "fs/promises";
import { isCodexCLIAvailable } from "../codex-cli";

const mockReadFile = vi.mocked(readFile);

describe("codex-cli auth resolves a real OPENAI_API_KEY only (PROV-03 / D-01)", () => {
  const savedKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    mockReadFile.mockReset();
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    // Restore so the env var does not leak into other tests.
    if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedKey;
  });

  it("is true when a real OPENAI_API_KEY env var is set", async () => {
    process.env.OPENAI_API_KEY = "sk-test-real-key";
    // env short-circuits before auth.json is consulted, but reject anyway.
    mockReadFile.mockRejectedValue(new Error("no auth file"));
    expect(await isCodexCLIAvailable()).toBe(true);
  });

  it("is true when auth.json exposes a real OPENAI_API_KEY", async () => {
    mockReadFile.mockResolvedValue(
      JSON.stringify({ OPENAI_API_KEY: "sk-from-auth-json" })
    );
    expect(await isCodexCLIAvailable()).toBe(true);
  });

  it("is false when env is unset and no auth.json key is resolvable", async () => {
    mockReadFile.mockRejectedValue(new Error("no auth file"));
    expect(await isCodexCLIAvailable()).toBe(false);
  });

  it("is false when auth.json has no OPENAI_API_KEY (never falls back to a token)", async () => {
    mockReadFile.mockResolvedValue(JSON.stringify({ OPENAI_API_KEY: null }));
    expect(await isCodexCLIAvailable()).toBe(false);
  });
});

describe("codex-cli source guard: OAuth replay path stays deleted", () => {
  const src = readFileSync(
    join(process.cwd(), "src/lib/ai/providers/codex-cli.ts"),
    "utf-8"
  );

  // Substrings are assembled by concatenation so this test file itself never
  // embeds the banned literals verbatim (keeps codex-cli's grep gate clean and
  // avoids this guard tripping on its own source).
  it("does not reference the OpenAI OAuth token endpoint host", () => {
    const host = "oauth2." + "openai" + ".com";
    expect(src).not.toContain(host);
  });

  it("does not reference the OAuth access-token field", () => {
    const accessTokenField = "access" + "_" + "token";
    expect(src).not.toContain(accessTokenField);
  });

  it("does not reference the OAuth refresh-token field", () => {
    const refreshTokenField = "refresh" + "_" + "token";
    expect(src).not.toContain(refreshTokenField);
  });
});
