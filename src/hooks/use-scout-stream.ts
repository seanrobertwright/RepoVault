"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RepoSuggestion } from "@/lib/scout-ai/types";

interface StreamState {
  /** The chat the reply belongs to, which may not be the one on screen. */
  sessionId: string | null;
  isStreaming: boolean;
  streamedText: string;
  toolStatus: string | null;
  repos: RepoSuggestion[];
  error: string | null;
}

const TOOL_LABELS: Record<string, string> = {
  web_search: "Searching the web",
  github_search: "Searching GitHub",
  github_repo_info: "Fetching repo details",
};

/**
 * Streams one reply at a time. Asking again while a reply is streaming, or leaving
 * the page, stops listening to it without cancelling it, so the API still saves it.
 */
export function useScoutStream() {
  const [state, setState] = useState<StreamState>({
    sessionId: null,
    isStreaming: false,
    streamedText: "",
    toolStatus: null,
    repos: [],
    error: null,
  });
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

      setState({
        sessionId,
        isStreaming: true,
        streamedText: "",
        toolStatus: null,
        repos: [],
        error: null,
      });

      try {
        const res = await fetch(
          `/api/chat/${sessionId}/messages/stream`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
            signal: controller.signal,
          }
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Stream failed" }));
          update((s) => ({
            ...s,
            isStreaming: false,
            error: err.error || `HTTP ${res.status}`,
          }));
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          update((s) => ({ ...s, isStreaming: false, error: "No stream body" }));
          return;
        }

        const decoder = new TextDecoder();
        // Both carry over, because a chunk can end anywhere inside an event.
        let buffer = "";
        let eventType = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (line.startsWith("event: ")) {
              eventType = line.slice(7).trim();
            } else if (line.startsWith("data: ") && eventType) {
              try {
                const data = JSON.parse(line.slice(6));
                if (isCurrent()) handleEvent(eventType, data, setState, onDone);
              } catch {
                // Ignore malformed JSON
              }
              eventType = "";
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          // User cancelled
        } else {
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
    []
  );

  const cancel = useCallback(() => {
    currentRef.current?.abort();
  }, []);

  return { ...state, sendMessage, cancel };
}

function handleEvent(
  type: string,
  data: Record<string, unknown>,
  setState: React.Dispatch<React.SetStateAction<StreamState>>,
  onDone?: (messageId: string) => void
) {
  switch (type) {
    case "text":
      setState((s) => ({
        ...s,
        streamedText: s.streamedText + (data.content as string),
        toolStatus: null,
      }));
      break;
    case "tool_call":
      setState((s) => ({
        ...s,
        toolStatus:
          TOOL_LABELS[data.tool as string] ||
          `Using ${data.tool}...`,
      }));
      break;
    case "repos":
      setState((s) => ({
        ...s,
        repos: data.suggestions as RepoSuggestion[],
      }));
      break;
    case "done":
      onDone?.(data.messageId as string);
      break;
    case "error":
      setState((s) => ({
        ...s,
        error: data.message as string,
      }));
      break;
  }
}
