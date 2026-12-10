"use client";

import { Link } from "@/shell/link";
import { Brain, Loader2 } from "lucide-react";
import { useAISettings } from "@/hooks/use-ai";
import { getProviderDescriptor } from "@/lib/ai/provider-registry";

export function AIStatusIndicator() {
  const { data, isLoading } = useAISettings();

  const status = {
    loading: isLoading,
    provider: data?.provider || "none",
    model: data?.model || "",
    isConfigured: data?.isConfigured || false,
  };

  if (status.loading) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-800/50 border border-gray-700/50 text-xs text-gray-500">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>AI</span>
      </div>
    );
  }

  const providerLabel = getProviderDescriptor(status.provider)?.shortLabel ?? "";
  const modelShort = status.model?.split("-")[0] || status.model || "";

  return (
    <Link
      href="/settings/ai"
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors ${
        status.isConfigured
          ? "bg-green-500/10 border border-green-500/20 text-green-400 hover:bg-green-500/20"
          : "bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20"
      }`}
      title={
        status.isConfigured
          ? `AI: ${providerLabel} (${status.model})`
          : "AI not configured — click to set up"
      }
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status.isConfigured ? "bg-green-400" : "bg-red-400"
        }`}
      />
      <Brain className="w-3 h-3" />
      {status.isConfigured ? (
        <span>
          {providerLabel} · {modelShort}
        </span>
      ) : (
        <span>AI Off</span>
      )}
    </Link>
  );
}
