import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ChatEvent, ScoutSuggestion } from "@/generated/api-types";
import {
  desktopApproval,
  desktopTransport,
  type ScoutApproval,
  type ScoutTransport,
  useScoutStream,
  webTransport,
} from "../use-scout-stream";

const SUGGESTION: ScoutSuggestion = {
  repo: {
    githubId: 0,
    fullName: "acme/alpha",
    name: "alpha",
    owner: "acme",
    description: "A Rust parser",
    url: "https://github.com/acme/alpha",
    language: "Rust",
    stargazersCount: 12,
    forksCount: 3,
  },
  why: "Try acme/alpha.",
  relevanceScore: 0,
  relevantFeatures: ["parser"],
};

/** A transport that answers with these events, and records what it was asked. */
function answering(events: ChatEvent[]) {
  const asked: { chatId: string; content: string; signal: AbortSignal }[] = [];
  const transport: ScoutTransport = async function* (chatId, question, signal) {
    asked.push({ chatId, content: question.content ?? "", signal });
    for (const event of events) yield event;
  };
  return { transport, asked };
}

/** A transport that sends the events it is given, one at a time. `null` ends it. */
function controlled() {
  const queue: (ChatEvent | null)[] = [];
  let wake: (() => void) | null = null;
  let signal: AbortSignal | undefined;
  const transport: ScoutTransport = async function* (_chatId, _question, abort) {
    signal = abort;
    while (!abort.aborted) {
      const next = queue.shift();
      if (next === undefined) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          abort.addEventListener("abort", () => resolve(), { once: true });
        });
        continue;
      }
      if (next === null) return;
      yield next;
    }
  };
  return {
    transport,
    send: (event: ChatEvent | null) => {
      queue.push(event);
      wake?.();
      wake = null;
    },
    signal: () => signal,
  };
}

describe("useScoutStream", () => {
  it("shows the answer as it arrives, then says it is done", async () => {
    const { transport, asked } = answering([
      { event: "text", data: { content: "Let me look. " } },
      { event: "tool_call", data: { tool: "github_repo_info", query: "acme/alpha" } },
      { event: "text", data: { content: "Try acme/alpha." } },
      { event: "repos", data: { suggestions: [SUGGESTION] } },
      { event: "done", data: { messageId: "m1", usage: { inputTokens: 1, outputTokens: 2 } } },
    ]);
    const onDone = vi.fn();
    const { result } = renderHook(() => useScoutStream(transport));

    await act(() => result.current.sendMessage("chat-1", "A parser?", onDone));

    expect(asked).toEqual([expect.objectContaining({ chatId: "chat-1", content: "A parser?" })]);
    expect(result.current).toMatchObject({
      sessionId: "chat-1",
      isStreaming: false,
      streamedText: "Let me look. Try acme/alpha.",
      toolStatus: null,
      repos: [SUGGESTION],
      error: null,
    });
    expect(onDone).toHaveBeenCalledWith("m1");
  });

  it("says which tool Scout is using until more text arrives", async () => {
    const stream = controlled();
    const { result } = renderHook(() => useScoutStream(stream.transport));

    let sent: Promise<void>;
    act(() => {
      sent = result.current.sendMessage("chat-1", "A parser?");
    });
    await act(async () => stream.send({ event: "tool_call", data: { tool: "web_search", query: "rust parser" } }));
    await waitFor(() => expect(result.current.toolStatus).toBe("Searching the web"));
    expect(result.current.isStreaming).toBe(true);

    await act(async () => stream.send({ event: "text", data: { content: "Found one." } }));
    await waitFor(() => expect(result.current.streamedText).toBe("Found one."));
    expect(result.current.toolStatus).toBeNull();

    await act(async () => {
      stream.send(null);
      await sent!;
    });
    expect(result.current.isStreaming).toBe(false);
  });

  it("keeps what had arrived when the answer stops with an error", async () => {
    const { transport } = answering([
      { event: "text", data: { content: "Try acme" } },
      { event: "error", data: { message: "The AI provider stopped: Overloaded" } },
    ]);
    const onDone = vi.fn();
    const { result } = renderHook(() => useScoutStream(transport));

    await act(() => result.current.sendMessage("chat-1", "A parser?", onDone));

    expect(result.current).toMatchObject({
      isStreaming: false,
      streamedText: "Try acme",
      error: "The AI provider stopped: Overloaded",
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows why an answer couldn't start", async () => {
    const transport: ScoutTransport = async function* () {
      yield* [];
      throw new Error("No AI provider configured. Go to Settings → AI and select a provider.");
    };
    const { result } = renderHook(() => useScoutStream(transport));

    await act(() => result.current.sendMessage("chat-1", "A parser?"));

    expect(result.current.error).toBe("No AI provider configured. Go to Settings → AI and select a provider.");
    expect(result.current.isStreaming).toBe(false);
  });

  it("stops the request when the user cancels, without an error", async () => {
    const stream = controlled();
    const { result } = renderHook(() => useScoutStream(stream.transport));
    let sent: Promise<void>;
    act(() => {
      sent = result.current.sendMessage("chat-1", "A parser?");
    });
    await act(async () => stream.send({ event: "text", data: { content: "Thinking" } }));
    await waitFor(() => expect(result.current.streamedText).toBe("Thinking"));

    await act(async () => {
      result.current.cancel();
      await sent!;
    });

    expect(stream.signal()?.aborted).toBe(true);
    expect(result.current).toMatchObject({ isStreaming: false, error: null, streamedText: "Thinking" });
  });

  it("stops the request when the user leaves the page", async () => {
    const stream = controlled();
    const { result, unmount } = renderHook(() => useScoutStream(stream.transport));
    act(() => {
      void result.current.sendMessage("chat-1", "A parser?");
    });
    await act(async () => stream.send({ event: "text", data: { content: "Thinking" } }));
    await waitFor(() => expect(result.current.streamedText).toBe("Thinking"));

    unmount();

    expect(stream.signal()?.aborted).toBe(true);
  });

  it("listens only to the latest question", async () => {
    const first = controlled();
    const second = answering([{ event: "text", data: { content: "Second answer" } }]);
    let transport = first.transport;
    const { result } = renderHook(() => useScoutStream((...args) => transport(...args)));
    act(() => {
      void result.current.sendMessage("chat-1", "First?");
    });

    transport = second.transport;
    await act(() => result.current.sendMessage("chat-2", "Second?"));
    await act(async () => first.send({ event: "text", data: { content: "First answer" } }));

    expect(result.current).toMatchObject({ sessionId: "chat-2", streamedText: "Second answer" });
    expect(first.signal()?.aborted).toBe(false);
  });
});

describe("webTransport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A response whose body arrives in these pieces. */
  const streamed = (pieces: string[], init: ResponseInit = {}) =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" }, ...init },
    );

  const collect = async (events: AsyncIterable<ChatEvent>) => {
    const all: ChatEvent[] = [];
    for await (const event of events) all.push(event);
    return all;
  };

  it("posts the question and reads server-sent events, even when a piece ends inside one", async () => {
    const fetch = vi.fn().mockResolvedValue(
      streamed([
        'event: text\ndata: {"content":"Try "}\n\nevent: te',
        'xt\ndata: {"content":"acme/alpha."}\n',
        '\nevent: done\ndata: {"messageId":"m1","usage":null}\n\n',
      ]),
    );
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;

    const events = await collect(webTransport("chat-1", { content: "A parser?" }, signal));

    expect(events).toEqual([
      { event: "text", data: { content: "Try " } },
      { event: "text", data: { content: "acme/alpha." } },
      { event: "done", data: { messageId: "m1", usage: null } },
    ]);
    expect(fetch).toHaveBeenCalledWith("/api/chat/chat-1/messages/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "A parser?" }),
      signal,
    });
  });

  it("throws the server's message when the answer can't start", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ error: "Session not found" }, { status: 404 })),
    );

    await expect(collect(webTransport("gone", { content: "Hi" }, new AbortController().signal))).rejects.toThrow(
      "Session not found",
    );
  });

  it("names the status when the server's answer has no message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 502 })));

    await expect(collect(webTransport("chat-1", { content: "Hi" }, new AbortController().signal))).rejects.toThrow(
      "HTTP 502",
    );
  });
});

describe("approvals", () => {
  const APPROVAL: ChatEvent = {
    event: "approval",
    data: { id: "a1", tool: "save_repo", action: "Save acme/alpha to your vault" },
  };

  it.each([true, false])("waits for the user, and sends their answer (allow: %s)", async (allow) => {
    const { transport, send } = controlled();
    const answer = vi.fn<ScoutApproval>().mockResolvedValue(undefined);
    const { result } = renderHook(() => useScoutStream(transport, answer));

    let sending: Promise<void>;
    act(() => {
      sending = result.current.sendMessage("chat-1", "Save alpha");
    });
    send(APPROVAL);
    await waitFor(() =>
      expect(result.current.approval).toEqual({ id: "a1", tool: "save_repo", action: "Save acme/alpha to your vault" }),
    );

    await act(() => result.current.answerApproval(allow));

    expect(answer).toHaveBeenCalledExactlyOnceWith("chat-1", "a1", allow);
    expect(result.current.approval).toBeNull();
    send(null);
    await act(() => sending);
  });

  it("forgets the approval once the answer ends, as the app denies it", async () => {
    const { transport, send } = controlled();
    const answer = vi.fn<ScoutApproval>();
    const { result } = renderHook(() => useScoutStream(transport, answer));

    let sending: Promise<void>;
    act(() => {
      sending = result.current.sendMessage("chat-1", "Save alpha");
    });
    send(APPROVAL);
    await waitFor(() => expect(result.current.approval).not.toBeNull());
    act(() => result.current.cancel());
    await act(() => sending);

    expect(result.current.approval).toBeNull();
    expect(answer).not.toHaveBeenCalled();
  });

  it("shows the app's message when the answer can't be given", async () => {
    const { transport, send } = controlled();
    const answer = vi.fn<ScoutApproval>().mockRejectedValue(new Error("Nothing waits for this approval"));
    const { result } = renderHook(() => useScoutStream(transport, answer));

    act(() => {
      void result.current.sendMessage("chat-1", "Save alpha");
    });
    send(APPROVAL);
    await waitFor(() => expect(result.current.approval).not.toBeNull());
    await act(() => result.current.answerApproval(true));

    expect(result.current.error).toBe("Nothing waits for this approval");
    expect(result.current.approval).toBeNull();
  });

  it("shows a notice, such as that Scout forgot the earlier messages", async () => {
    const { transport } = answering([
      { event: "notice", data: { message: "Antigravity has forgotten the earlier messages." } },
      { event: "text", data: { content: "Hi." } },
      { event: "done", data: { messageId: "m1", usage: null } },
    ]);
    const { result } = renderHook(() => useScoutStream(transport));

    await act(() => result.current.sendMessage("chat-1", "Hello"));

    expect(result.current.notice).toBe("Antigravity has forgotten the earlier messages.");
    expect(result.current.streamedText).toBe("Hi.");
  });
});

describe("desktopApproval", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers through the app's command", async () => {
    const invoke = vi.fn().mockResolvedValue(null);
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke });

    await desktopApproval("chat-1", "a1", false);

    expect(invoke).toHaveBeenCalledExactlyOnceWith("answer_scout_approval", {
      chatId: "chat-1",
      approval: "a1",
      allow: false,
    });
  });

  it("throws the app's message when it refuses", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {
      invoke: vi.fn().mockRejectedValue({ error: "Nothing waits for this approval" }),
    });

    await expect(desktopApproval("chat-1", "a1", true)).rejects.toThrow("Nothing waits for this approval");
  });
});

describe("desktopTransport", () => {
  /**
   * The parts of the desktop app's IPC that a channel uses. `deliver` sends a channel's
   * raw message as the app does: `{ message, index }`, or `{ end, index }` once the app
   * drops the channel.
   */
  function desktop() {
    const callbacks = new Map<number, (raw: unknown) => void>();
    let nextId = 40;
    const invoke = vi.fn<(command: string, args: Record<string, unknown>) => Promise<unknown>>();
    vi.stubGlobal("__TAURI_INTERNALS__", {
      invoke,
      transformCallback: (callback: (raw: unknown) => void) => {
        nextId += 1;
        callbacks.set(nextId, callback);
        return nextId;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
    });
    const deliver = (channel: unknown, raw: unknown) => {
      const id = Number(String(channel).replace("__CHANNEL__:", ""));
      callbacks.get(id)?.(raw);
    };
    return { invoke, deliver, callbacks };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const collect = async (events: AsyncIterable<ChatEvent>) => {
    const all: ChatEvent[] = [];
    for await (const event of events) all.push(event);
    return all;
  };

  it("asks the app's command and gives the channel's events in the order they were sent", async () => {
    const { invoke, deliver, callbacks } = desktop();
    invoke.mockImplementation(async (_command, args) => {
      // A large message comes later than the small one after it.
      deliver(args.events, { message: { event: "text", data: { content: "acme/alpha." } }, index: 1 });
      deliver(args.events, { message: { event: "text", data: { content: "Try " } }, index: 0 });
      setTimeout(() => {
        deliver(args.events, { message: { event: "done", data: { messageId: "m1", usage: null } }, index: 2 });
        deliver(args.events, { end: true, index: 3 });
      }, 10);
      return null;
    });
    const signal = new AbortController().signal;

    const events = await collect(desktopTransport("chat-1", { content: "A parser?" }, signal));

    expect(events).toEqual([
      { event: "text", data: { content: "Try " } },
      { event: "text", data: { content: "acme/alpha." } },
      { event: "done", data: { messageId: "m1", usage: null } },
    ]);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("stream_scout_reply", {
      chatId: "chat-1",
      question: { content: "A parser?" },
      events: "__CHANNEL__:41",
    });
    expect(callbacks.size).toBe(0);
  });

  it("throws the app's message when the answer can't start", async () => {
    const { invoke, callbacks } = desktop();
    invoke.mockRejectedValue({ error: "Unauthorized" });

    await expect(
      collect(desktopTransport("chat-1", { content: "Hi" }, new AbortController().signal)),
    ).rejects.toThrow("Unauthorized");
    expect(invoke).not.toHaveBeenCalledWith("cancel_scout_reply", expect.anything());
    expect(callbacks.size).toBe(0);
  });

  it("asks the app to stop the answer when the user cancels", async () => {
    const { invoke, deliver } = desktop();
    invoke.mockImplementation((command, args) => {
      if (command === "cancel_scout_reply") return Promise.resolve(null);
      deliver(args.events, { message: { event: "text", data: { content: "Thinking" } }, index: 0 });
      return new Promise(() => {});
    });
    const controller = new AbortController();
    const events = desktopTransport("chat-1", { content: "Hi" }, controller.signal)[Symbol.asyncIterator]();

    expect(await events.next()).toEqual({ done: false, value: { event: "text", data: { content: "Thinking" } } });
    const after = events.next();
    controller.abort();

    expect(await after).toEqual({ done: true, value: undefined });
    expect(invoke).toHaveBeenCalledWith("cancel_scout_reply", { reply: 41 });
  });

  it("is what the hook uses in the desktop app", async () => {
    const { invoke, deliver } = desktop();
    invoke.mockImplementation(async (_command, args) => {
      deliver(args.events, { message: { event: "text", data: { content: "From the app" } }, index: 0 });
      deliver(args.events, { end: true, index: 1 });
      return null;
    });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useScoutStream());

    await act(() => result.current.sendMessage("chat-1", "A parser?"));

    expect(result.current.streamedText).toBe("From the app");
    expect(fetch).not.toHaveBeenCalled();
  });
});
