"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatEvent, ScoutQuestion, ScoutSuggestion } from "@/generated/api-types";

interface StreamState {
  /** The chat the reply belongs to, which may not be the one on screen. */
  sessionId: string | null;
  isStreaming: boolean;
  streamedText: string;
  toolStatus: string | null;
  repos: ScoutSuggestion[];
  error: string | null;
}

/**
 * Sends a question to Scout and gives its answer as typed events, in order, until the
 * last one. Aborting `signal` stops the answer. It throws, with a message for the user,
 * when the answer can't start. The web sends the question over HTTP; the desktop app can
 * pass a transport of its own.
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
};

/**
 * Streams one reply at a time. Cancelling stops the reply and the request to the
 * provider. Asking again while a reply is streaming, or leaving the page in the app,
 * stops listening to it without cancelling it, so it is still saved. Closing the tab
 * ends the request, which stops the reply.
 */
export function useScoutStream(transport: ScoutTransport = webTransport) {
  const [state, setState] = useState<StreamState>(IDLE);
  // The request being listened to. Anything that arrives for another one is ignored.
  const currentRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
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
        update((s) => ({ ...s, isStreaming: false, toolStatus: null }));
        if (isCurrent()) currentRef.current = null;
      }
    },
    [transport]
  );

  const cancel = useCallback(() => {
    currentRef.current?.abort();
  }, []);

  return { ...state, sendMessage, cancel };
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
