"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Brain, Loader2 } from "lucide-react";

export function AIStatusIndicator() {
  const [status, setStatus] = useState<{
    loading: boolean;
    provider: string;
    model: string;
    isConfigured: boolean;
  }>({
    loading: true,
    provider: "none",
    model: "",
    isConfigured: false,
  });

  useEffect(() => {
    async function check() {
      try {
        const res = await fetch("/api/settings/ai");
        if (res.ok) {
          const data = await res.json();
          setStatus({
            loading: false,
            provider: data.provider || "none",
            model: data.model || "",
            isConfigured: data.isConfigured || false,
          });
        } else {
          setStatus((s) => ({ ...s, loading: false }));
        }
      } catch {
        setStatus((s) => ({ ...s, loading: false }));
      }
    }
    check();
  }, []);

  const PROVIDER_SHORT: Record<string, string> = {
    "claude-cli": "Claude",
    "codex-cli": "Codex",
    "gemini-cli": "Gemini",
    anthropic: "Claude",
    "github-copilot": "Copilot",
    "openai-compat": "OpenAI",
  };

  if (status.loading) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-800/50 border border-gray-700/50 text-xs text-gray-500">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>AI</span>
      </div>
    );
  }

  const providerLabel = PROVIDER_SHORT[status.provider] || "";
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
