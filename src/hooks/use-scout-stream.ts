"use client";

import { useCallback, useRef, useState } from "react";
import type { RepoSuggestion } from "@/lib/scout-ai/types";

interface StreamState {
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

export function useScoutStream() {
  const [state, setState] = useState<StreamState>({
    isStreaming: false,
    streamedText: "",
    toolStatus: null,
    repos: [],
    error: null,
  });
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (
      sessionId: string,
      content: string,
      onDone?: (messageId: string) => void
    ) => {
      setState({
        isStreaming: true,
        streamedText: "",
        toolStatus: null,
        repos: [],
        error: null,
      });

      const controller = new AbortController();
      abortRef.current = controller;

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
          setState((s) => ({
            ...s,
            isStreaming: false,
            error: err.error || `HTTP ${res.status}`,
          }));
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setState((s) => ({ ...s, isStreaming: false, error: "No stream body" }));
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
                handleEvent(eventType, data, setState, onDone);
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
          setState((s) => ({
            ...s,
            error: err instanceof Error ? err.message : "Stream failed",
          }));
        }
      } finally {
        setState((s) => ({ ...s, isStreaming: false, toolStatus: null }));
        abortRef.current = null;
      }
    },
    []
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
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
