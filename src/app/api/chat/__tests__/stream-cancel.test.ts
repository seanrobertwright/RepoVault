// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChildProcess } from "child_process";
import { NextRequest } from "next/server";

// The real Claude CLI provider runs here, with a stand-in for the `claude` program.
const claude = vi.hoisted(() => ({ script: "", started: [] as ChildProcess[] }));
vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  const { promisify } = await import("util");
  const run = promisify(actual.execFile);
  const execFile = Object.assign(() => {}, {
    [promisify.custom]: (_file: string, _args: string[], options: object) => {
      const running = run(process.execPath, ["-e", claude.script], options);
      claude.started.push(running.child);
      return running;
    },
  });
  return { ...actual, default: { ...actual, execFile }, execFile };
});

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" }, expires: "2099-01-01" }),
  getGitHubAccessToken: vi.fn().mockResolvedValue("gho_fake_token"),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chatSession: {
      findFirst: vi.fn().mockResolvedValue({ id: "session-1", userId: "user-1" }),
      update: vi.fn(),
    },
    chatMessage: {
      create: vi.fn().mockResolvedValue({ id: "msg-1" }),
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([{ role: "user", content: "hello" }]),
    },
  },
}));
vi.mock("@/lib/ai/ai-settings", () => ({
  getAISettings: vi.fn().mockResolvedValue({
    provider: "claude-cli",
    apiKey: "",
    model: "haiku",
    endpointUrl: "",
    features: {},
    isConfigured: true,
  }),
}));
vi.mock("@/lib/scout-ai/context", () => ({
  buildUserContext: vi.fn().mockResolvedValue({ userContext: {} }),
}));
vi.mock("@/lib/scout-ai/system-prompt", () => ({
  buildScoutSystemPrompt: vi.fn().mockReturnValue("system prompt"),
}));
vi.mock("@/lib/ai/usage-tracker", () => ({ logUsage: vi.fn() }));

import { POST } from "../[sessionId]/messages/stream/route";

const ask = () =>
  POST(
    new NextRequest("http://localhost:6809/api/chat/session-1/messages/stream", {
      method: "POST",
      body: JSON.stringify({ content: "hello" }),
    }),
    { params: Promise.resolve({ sessionId: "session-1" }) },
  );

const hasEnded = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

beforeEach(() => {
  claude.started.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  claude.started.forEach((child) => child.kill());
});

describe("Scout replies from the Claude CLI", () => {
  it("ends the running program when the reply is cancelled", async () => {
    claude.script = "setInterval(() => {}, 1000)";
    const reply = await ask();
    await vi.waitFor(() => expect(claude.started).toHaveLength(1));
    expect(hasEnded(claude.started[0])).toBe(false);

    await reply.body!.cancel();

    await vi.waitFor(() => expect(hasEnded(claude.started[0])).toBe(true), 4_000);
    expect(claude.started).toHaveLength(1);
  });

  it("may take longer than the 60 seconds other providers get", async () => {
    // The route's own limit passes at once; the program's 2-minute limit stays as it is.
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      run: () => void,
      ms?: number,
      ...args: []
    ) => realSetTimeout(run, ms === 60_000 ? 0 : ms, ...args)) as typeof setTimeout);
    claude.script = `setTimeout(() => console.log(JSON.stringify({ result: "Try octo/parser" })), 300)`;

    const events = await (await ask()).text();

    expect(events).toContain("Try octo/parser");
    expect(events).not.toContain("event: error");
  });
});
