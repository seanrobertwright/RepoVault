"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Loader2, Brain, Zap, Palette } from "lucide-react";
import { ThemeSwitcherFull } from "@/components/layout/theme-switcher";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export function SettingsClient() {
  const [aiStatus, setAiStatus] = useState<{
    checking: boolean;
    provider: string;
    model: string;
    isConfigured: boolean;
    connected: boolean | null;
    error: string | null;
  }>({
    checking: true,
    provider: "none",
    model: "",
    isConfigured: false,
    connected: null,
    error: null,
  });
  const [testing, setTesting] = useState(false);

  // Check AI provider status on load
  useEffect(() => {
    async function checkAI() {
      try {
        const res = await fetch("/api/settings/ai");
        if (res.ok) {
          const data = await res.json();
          setAiStatus({
            checking: false,
            provider: data.provider || "none",
            model: data.model || "",
            isConfigured: data.isConfigured || false,
            connected: null,
            error: null,
          });
        } else {
          setAiStatus((s) => ({ ...s, checking: false }));
        }
      } catch {
        setAiStatus((s) => ({ ...s, checking: false }));
      }
    }
    checkAI();
  }, []);

  const handleTestConnection = async () => {
    setTesting(true);
    setAiStatus((s) => ({ ...s, connected: null, error: null }));
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feature: "connectionTest",
          messages: [{ role: "user", content: "Respond with only the word: connected" }],
          options: { maxTokens: 10, temperature: 0 },
        }),
      });
      if (res.ok) {
        setAiStatus((s) => ({ ...s, connected: true, error: null }));
      } else {
        const data = await res.json().catch(() => ({ error: "Connection failed" }));
        // Extract a human-readable message from potentially nested error JSON
        let errorMsg = data.error || "Connection failed";
        if (errorMsg.length > 120) {
          // Try to extract just the message field from JSON error blobs
          const msgMatch = errorMsg.match(/"message"\s*:\s*"([^"]+)"/);
          errorMsg = msgMatch ? msgMatch[1] : errorMsg.slice(0, 120) + "...";
        }
        setAiStatus((s) => ({ ...s, connected: false, error: errorMsg }));
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Connection failed";
      const errorMsg = raw.length > 120 ? raw.slice(0, 120) + "..." : raw;
      setAiStatus((s) => ({
        ...s,
        connected: false,
        error: errorMsg,
      }));
    } finally {
      setTesting(false);
    }
  };

  const PROVIDER_LABELS: Record<string, string> = {
    none: "Disabled",
    "claude-cli": "Claude Code CLI",
    "codex-cli": "Codex CLI (OpenAI)",
    "gemini-cli": "Gemini CLI",
    anthropic: "Claude (API Key)",
    "github-copilot": "GitHub Copilot",
    "openai-compat": "OpenAI-compatible",
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Theme Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Palette className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle>Theme</CardTitle>
              <CardDescription>Choose a color theme for your dashboard</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ThemeSwitcherFull />
        </CardContent>
      </Card>

      {/* AI Provider Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Brain className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle>AI Provider</CardTitle>
              <CardDescription>Configure AI-powered features for your repos</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {aiStatus.checking ? (
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking AI configuration...
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Current Provider Status */}
              <div className={`flex items-start gap-2 p-3 rounded-lg text-sm break-words overflow-hidden ${
                !aiStatus.isConfigured
                  ? "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400"
                  : aiStatus.connected === true
                    ? "bg-green-500/10 border border-green-500/20 text-green-400"
                    : aiStatus.connected === false
                      ? "bg-red-500/10 border border-red-500/20 text-red-400"
                      : "bg-blue-500/10 border border-blue-500/20 text-blue-400"
              }`}>
                {!aiStatus.isConfigured ? (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    No AI provider configured — AI features are disabled
                  </>
                ) : aiStatus.connected === true ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Connected to {PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider}
                    {aiStatus.model && ` (${aiStatus.model})`}
                  </>
                ) : aiStatus.connected === false ? (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    Connection failed: {aiStatus.error}
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    {PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider} configured
                    {aiStatus.model && ` (${aiStatus.model})`}
                    {" — click Test Connection to verify"}
                  </>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3">
                <Link
                  href="/settings/ai"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all"
                >
                  <Brain className="w-4 h-4" />
                  {aiStatus.isConfigured ? "Change Provider" : "Configure Provider"}
                </Link>
                {aiStatus.isConfigured && (
                  <button
                    onClick={handleTestConnection}
                    disabled={testing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-all disabled:opacity-50"
                  >
                    {testing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {testing ? "Testing..." : "Test Connection"}
                  </button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Advanced Settings Section */}
      <Card className="opacity-50 select-none">
        <CardHeader>
          <CardTitle>Advanced Settings</CardTitle>
          <CardDescription>
            More customization options coming soon.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
