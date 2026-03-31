"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useAISettings() {
  return useQuery({
    queryKey: ["ai-settings"],
    queryFn: async () => {
      const res = await fetch("/api/settings/ai");
      if (!res.ok) throw new Error("Failed to fetch AI settings");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateAISettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      provider?: string;
      apiKey?: string;
      model?: string;
      endpointUrl?: string;
      features?: Record<string, boolean>;
    }) => {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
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
      return res.json();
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
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: params.feature, messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI request failed");
      }
      return res.json();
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
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "codeReview", messages, options: { temperature: 0.2 } }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI review failed");
      }
      const data = await res.json();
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
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "issueTriage", messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI triage failed");
      }
      const data = await res.json();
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
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "failureAnalysis", messages }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI analysis failed");
      }
      return res.json();
    },
  });
}

export function useSemanticSearch() {
  return useMutation({
    mutationFn: async (params: { query: string; repoFullName?: string; contentType?: string }) => {
      const res = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Search failed");
      }
      return res.json();
    },
  });
}
