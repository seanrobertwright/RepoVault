"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AiSearch,
  AiSearchResults,
  AiSettingsChange,
  AiSettingsView,
  Answer,
  CliStatuses,
  Question,
  UsageStats,
} from "@/generated/api-types";

/** Asks the user's AI provider for one answer. */
async function ask(question: Question, failure: string): Promise<Answer> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(question satisfies Question),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || failure);
  }
  return (await res.json()) as Answer;
}

export function useAISettings() {
  return useQuery({
    queryKey: ["ai-settings"],
    queryFn: async () => {
      const res = await fetch("/api/settings/ai");
      if (!res.ok) throw new Error("Failed to fetch AI settings");
      return (await res.json()) as AiSettingsView;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateAISettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: AiSettingsChange) => {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data satisfies AiSettingsChange),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update settings");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-settings"] });
    },
  });
}

async function fetchCliStatuses(refresh: boolean): Promise<CliStatuses> {
  const res = await fetch(refresh ? "/api/ai/cli-status?refresh=true" : "/api/ai/cli-status");
  if (!res.ok) throw new Error("Failed to check the AI command-line tools");
  return (await res.json()) as CliStatuses;
}

/**
 * Whether each provider that runs a program on the server's computer can answer, and the
 * command that fixes it when it can't. `refresh` checks again now.
 */
export function useCliStatuses() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["ai-cli-status"],
    queryFn: () => fetchCliStatuses(false),
    staleTime: 60 * 1000,
  });
  const refresh = useMutation({
    mutationFn: () => fetchCliStatuses(true),
    onSuccess: (statuses) => queryClient.setQueryData(["ai-cli-status"], statuses),
  });
  return {
    statuses: query.data,
    failed: query.isError || refresh.isError,
    refresh: () => refresh.mutate(),
    refreshing: query.isFetching || refresh.isPending,
  };
}

export function useAIUsage(startDate?: string, endDate?: string) {
  const params = new URLSearchParams();
  if (startDate) params.set("startDate", startDate);
  if (endDate) params.set("endDate", endDate);
  const qs = params.toString();

  return useQuery({
    queryKey: ["ai-usage", startDate, endDate],
    queryFn: async () => {
      const res = await fetch(`/api/settings/ai/usage${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch usage stats");
      return (await res.json()) as UsageStats;
    },
    staleTime: 60 * 1000,
  });
}

export function useAISummary() {
  return useMutation({
    mutationFn: async (params: { feature: string; content: string; systemPrompt?: string }) => {
      const messages = [
        ...(params.systemPrompt ? [{ role: "system" as const, content: params.systemPrompt }] : []),
        { role: "user" as const, content: params.content },
      ];
      return ask({ feature: params.feature, messages }, "AI request failed");
    },
  });
}

export function useAIReview() {
  return useMutation({
    mutationFn: async (params: { diff: string; filename?: string }) => {
      const messages = [
        {
          role: "system" as const,
          content: `You are a senior code reviewer. Review the following diff for bugs, security vulnerabilities, style issues, and potential improvements. For each finding, respond with JSON array of objects: [{"line": <number>, "severity": "info"|"warning"|"error", "category": "bug"|"security"|"style"|"performance", "message": "<explanation>"}]. If no issues found, return [].`,
        },
        {
          role: "user" as const,
          content: params.filename
            ? `File: ${params.filename}\n\nDiff:\n${params.diff}`
            : params.diff,
        },
      ];
      const data = await ask({ feature: "codeReview", messages, options: { temperature: 0.2 } }, "AI review failed");
      try {
        return { annotations: JSON.parse(data.content), model: data.model };
      } catch {
        return { annotations: [], model: data.model, raw: data.content };
      }
    },
  });
}

export function useAITriage() {
  return useMutation({
    mutationFn: async (params: { title: string; body: string; existingLabels: string[] }) => {
      const messages = [
        {
          role: "system" as const,
          content: `You are an issue triage assistant. Given an issue title, body, and existing repo labels, suggest: labels (from the existing list), priority (low/medium/high/critical), and potential duplicate issue numbers if you recognize the pattern. Respond with JSON: {"labels": ["label1"], "priority": "medium", "duplicates": [], "reasoning": "brief explanation"}`,
        },
        {
          role: "user" as const,
          content: `Title: ${params.title}\n\nBody:\n${params.body}\n\nExisting labels: ${params.existingLabels.join(", ")}`,
        },
      ];
      const data = await ask({ feature: "issueTriage", messages }, "AI triage failed");
      try {
        return { triage: JSON.parse(data.content), model: data.model };
      } catch {
        return { triage: null, model: data.model, raw: data.content };
      }
    },
  });
}

export function useAIFailureAnalysis() {
  return useMutation({
    mutationFn: async (params: { logContent: string; workflowName: string }) => {
      const messages = [
        {
          role: "system" as const,
          content: "You are a CI/CD debugging assistant. Analyze the following failed CI log and explain: 1) What failed, 2) Why it likely failed, 3) How to fix it. Be concise and actionable.",
        },
        {
          role: "user" as const,
          content: `Workflow: ${params.workflowName}\n\nLog (last 200 lines):\n${params.logContent}`,
        },
      ];
      return ask({ feature: "failureAnalysis", messages }, "AI analysis failed");
    },
  });
}

export function useSemanticSearch() {
  return useMutation({
    mutationFn: async (search: AiSearch) => {
      const res = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(search satisfies AiSearch),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Search failed");
      }
      return (await res.json()) as AiSearchResults;
    },
  });
}
