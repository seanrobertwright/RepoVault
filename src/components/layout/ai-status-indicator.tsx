"use client";

import { Link } from "@/shell/link";
import { Brain, Loader2 } from "lucide-react";
import { useAISettings, useCliStatuses } from "@/hooks/use-ai";
import { aiReady, classificationReady } from "@/lib/ai-readiness";

/**
 * The AI status on every page: whether the chosen provider can answer and whether commits
 * can be classified. Both read as off until the settings say otherwise, including when
 * they can't be read.
 */
export function AIStatusIndicator() {
  const { data, isLoading } = useAISettings();
  const { statuses } = useCliStatuses();
  const classifying = classificationReady(data, statuses);

  const status = {
    loading: isLoading,
    provider: data?.provider || "none",
    model: data?.model || "",
    ready: aiReady(data, statuses),
  };

  if (status.loading) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-800/50 border border-gray-700/50 text-xs text-gray-500">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>AI</span>
      </div>
    );
  }

  const providerLabel =
    data?.availableProviders.find(({ id }) => id === status.provider)?.shortLabel ?? "";
  const modelShort = status.model?.split("-")[0] || status.model || "";

  return (
    <Link
      href="/settings/ai"
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors ${
        status.ready
          ? "bg-green-500/10 border border-green-500/20 text-green-400 hover:bg-green-500/20"
          : "bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20"
      }`}
      title={
        status.ready
          ? `AI: ${providerLabel} (${status.model})`
          : "AI is off until a provider is ready — click to set up"
      }
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status.ready ? "bg-green-400" : "bg-red-400"
        }`}
      />
      <Brain className="w-3 h-3" />
      {status.ready ? (
        <span>
          {providerLabel} · {modelShort}
        </span>
      ) : (
        <span>AI Off</span>
      )}
      {!classifying && <span className="text-muted-foreground">· Classification off</span>}
    </Link>
  );
}
