"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatEvent, ErrorBody, ScoutQuestion, ScoutSuggestion } from "@/generated/api-types";
import { isDesktop } from "@/shell/session";

interface StreamState {
  /** The chat the reply belongs to, which may not be the one on screen. */
  sessionId: string | null;
  isStreaming: boolean;
  streamedText: string;
  toolStatus: string | null;
  repos: ScoutSuggestion[];
  error: string | null;
  /** What Scout waits for the user to allow or deny, while it waits. */
  approval: PendingApproval | null;
  /** Something the user should know about the chat, such as that Scout forgot it. */
  notice: string | null;
}

/** A change to the user's data that Scout asks to make. */
export interface PendingApproval {
  id: string;
  tool: string;
  /** What it will do, such as "Save acme/alpha to your vault". */
  action: string;
}

/**
 * Gives the user's answer to an approval that Scout waits for in a chat. It throws, with
 * a message for the user, when the app refuses it.
 */
export type ScoutApproval = (chatId: string, approvalId: string, allow: boolean) => Promise<void>;

/**
 * Sends a question to Scout and gives its answer as typed events, in order, until the
 * last one. Aborting `signal` stops the answer. It throws, with a message for the user,
 * when the answer can't start. The web sends the question over HTTP; the desktop app
 * sends it to its own command, which answers through a channel.
 */
export type ScoutTransport = (
  chatId: string,
  question: ScoutQuestion,
  signal: AbortSignal,
) => AsyncIterable<ChatEvent>;

/** Scout's answer as server-sent events from `POST /api/chat/{id}/messages/stream`. */
export async function* webTransport(
  chatId: string,
  question: ScoutQuestion,
  signal: AbortSignal,
): AsyncIterable<ChatEvent> {
  const res = await fetch(`/api/chat/${chatId}/messages/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(question),
    signal,
  });
  if (!res.ok) {
    const body: { error?: string } = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No stream body");

  const decoder = new TextDecoder();
  // Both carry over, because a piece can end anywhere inside an event.
  let buffer = "";
  let name = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("event: ")) {
        name = line.slice(7).trim();
      } else if (line.startsWith("data: ") && name) {
        try {
          yield { event: name, data: JSON.parse(line.slice(6)) } as ChatEvent;
        } catch {
          // An event that can't be read is left out.
        }
        name = "";
      }
    }
  }
}

/**
 * What the desktop app sends through a channel: a message and its number, or, once it is
 * done with the channel, how many messages it sent.
 */
type ChannelMessage = { message: ChatEvent; index: number } | { end: true; index: number };

/**
 * Scout's answer from the desktop app's `stream_scout_reply` command, through a Tauri
 * `Channel`. The app may deliver a large event after a later small one, so events are
 * given in the order the app sent them. Aborting `signal`, or no longer reading, asks
 * `cancel_scout_reply` to stop the answer and the request to the provider.
 */
export async function* desktopTransport(
  chatId: string,
  question: ScoutQuestion,
  signal: AbortSignal,
): AsyncIterable<ChatEvent> {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Only the desktop app streams through a channel.");

  const ready: ChatEvent[] = [];
  const early = new Map<number, ChatEvent>();
  let next = 0;
  // Set by callbacks, so typed by a cast: TypeScript would otherwise keep them at their first values.
  let sent = null as number | null;
  let answered = false as boolean;
  let refusal = null as { failure: unknown } | null;
  let wake: (() => void) | null = null;
  const notify = () => {
    wake?.();
    wake = null;
  };

  const channel = tauri.transformCallback((raw: ChannelMessage) => {
    if ("end" in raw) {
      sent = raw.index;
    } else {
      early.set(raw.index, raw.message);
      for (let event = early.get(next); event; event = early.get(next)) {
        ready.push(event);
        early.delete(next);
        next += 1;
      }
    }
    notify();
  });
  signal.addEventListener("abort", notify);
  tauri
    .invoke("stream_scout_reply", { chatId, question, events: `__CHANNEL__:${channel}` })
    .then(
      () => {
        answered = true;
      },
      (failure: unknown) => {
        refusal = { failure };
      },
    )
    .finally(notify);

  const ended = () => refusal !== null || (answered && sent !== null && next >= sent);
  try {
    while (!signal.aborted) {
      const event = ready.shift();
      if (event) {
        yield event;
        continue;
      }
      if (refusal) throw new Error(refusalMessage(refusal.failure));
      if (ended()) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  } finally {
    signal.removeEventListener("abort", notify);
    if (!ended()) {
      tauri.invoke("cancel_scout_reply", { reply: channel }).catch(() => {});
    }
    tauri.unregisterCallback(channel);
  }
}

/** The app's message for an answer that didn't start. */
function refusalMessage(failure: unknown): string {
  const error = (failure as Partial<ErrorBody> | null | undefined)?.error;
  if (typeof error === "string" && error) return error;
  return typeof failure === "string" && failure ? failure : "Stream failed";
}

/**
 * Answers an approval through the desktop app's `answer_scout_approval` command. Only the
 * desktop app asks for approvals: Antigravity, the provider that does, runs only there.
 */
export const desktopApproval: ScoutApproval = async (chatId, approvalId, allow) => {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Only the desktop app asks for approvals.");
  try {
    await tauri.invoke("answer_scout_approval", { chatId, approval: approvalId, allow });
  } catch (failure) {
    throw new Error(refusalMessage(failure));
  }
};

/** The desktop app's transport in the desktop app, and HTTP on the web. */
export const scoutTransport: ScoutTransport = (...args) =>
  (isDesktop() ? desktopTransport : webTransport)(...args);

const TOOL_LABELS: Record<string, string> = {
  web_search: "Searching the web",
  github_search: "Searching GitHub",
  github_repo_info: "Fetching repo details",
};

const IDLE: StreamState = {
  sessionId: null,
  isStreaming: false,
  streamedText: "",
  toolStatus: null,
  repos: [],
  error: null,
  approval: null,
  notice: null,
};

/**
 * Streams one reply at a time. Cancelling, or leaving the page (the hook unmounting),
 * stops the reply and the request to the provider. Asking again while a reply is
 * streaming stops listening to it without cancelling it, so it is still saved. Closing
 * the tab ends the request, which stops the reply. In the desktop app, loading another
 * page or closing the window stops it too.
 */
export function useScoutStream(
  transport: ScoutTransport = scoutTransport,
  approve: ScoutApproval = desktopApproval,
) {
  const [state, setState] = useState<StreamState>(IDLE);
  // The request being listened to. Anything that arrives for another one is ignored.
  const currentRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      currentRef.current?.abort();
      currentRef.current = null;
    },
    []
  );

  const sendMessage = useCallback(
    async (
      sessionId: string,
      content: string,
      onDone?: (messageId: string) => void
    ) => {
      const controller = new AbortController();
      currentRef.current = controller;
      const isCurrent = () => currentRef.current === controller;
      const update: typeof setState = (next) => {
        if (isCurrent()) setState(next);
      };

      setState({ ...IDLE, sessionId, isStreaming: true });

      try {
        for await (const event of transport(sessionId, { content }, controller.signal)) {
          if (isCurrent()) handleEvent(event, setState, onDone);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          update((s) => ({
            ...s,
            error: err instanceof Error ? err.message : "Stream failed",
          }));
        }
      } finally {
        // An approval ends with its answer, which the app denies.
        update((s) => ({ ...s, isStreaming: false, toolStatus: null, approval: null }));
        if (isCurrent()) currentRef.current = null;
      }
    },
    [transport]
  );

  const cancel = useCallback(() => {
    currentRef.current?.abort();
  }, []);

  /** Allows or denies what Scout waits for. Each answer covers that one change. */
  const answerApproval = useCallback(
    async (allow: boolean) => {
      const { sessionId, approval } = state;
      if (!sessionId || !approval) return;
      setState((s) => (s.approval?.id === approval.id ? { ...s, approval: null } : s));
      try {
        await approve(sessionId, approval.id, allow);
      } catch (err) {
        setState((s) => ({ ...s, error: err instanceof Error ? err.message : "The answer couldn't be sent" }));
      }
    },
    [state, approve]
  );

  return { ...state, sendMessage, cancel, answerApproval };
}

function handleEvent(
  event: ChatEvent,
  setState: React.Dispatch<React.SetStateAction<StreamState>>,
  onDone?: (messageId: string) => void
) {
  switch (event.event) {
    case "text":
      setState((s) => ({
        ...s,
        streamedText: s.streamedText + event.data.content,
        toolStatus: null,
      }));
      break;
    case "tool_call":
      setState((s) => ({
        ...s,
        toolStatus: TOOL_LABELS[event.data.tool] || `Using ${event.data.tool}...`,
      }));
      break;
    case "approval":
      setState((s) => ({ ...s, approval: event.data, toolStatus: null }));
      break;
    case "notice":
      setState((s) => ({ ...s, notice: event.data.message }));
      break;
    case "repos":
      setState((s) => ({ ...s, repos: event.data.suggestions }));
      break;
    case "done":
      onDone?.(event.data.messageId);
      break;
    case "error":
      setState((s) => ({ ...s, error: event.data.message }));
      break;
  }
}
