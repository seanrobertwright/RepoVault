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
