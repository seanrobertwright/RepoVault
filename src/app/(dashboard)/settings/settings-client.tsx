"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { LogIn, CheckCircle2, AlertCircle, Loader2, Sparkles, ExternalLink, RefreshCw, Brain } from "lucide-react";

export function SettingsClient() {
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [loginUrl, setLoginUrl] = useState<string | null>(null);

  const checkAuthStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/settings/claude-login");
      const data = await res.json();
      setAuthenticated(data.authenticated === true);
      if (!data.authenticated && data.error) {
        setMessage(data.error);
      }
    } catch {
      setAuthenticated(false);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkAuthStatus();
  }, []);

  const handleClaudeLogin = async () => {
    setLoading(true);
    setStatus("idle");
    setMessage("");
    setLoginUrl(null);

    try {
      const res = await fetch("/api/settings/claude-login", { method: "POST" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to initiate login");

      if (data.url) {
        setLoginUrl(data.url);
        setStatus("success");
        setMessage("Click the link below to authenticate with Anthropic, then click 'Check Status' to verify.");
      } else if (data.success) {
        setStatus("success");
        setMessage(data.message || "Authentication completed.");
        setAuthenticated(true);
      } else {
        throw new Error(data.error || "Unknown error");
      }
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {/* AI Integration Section */}
      <section className="bg-[#16162a] border border-gray-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-[#b44dff]/10 rounded-lg">
            <Sparkles className="w-5 h-5 text-[#b44dff]" />
          </div>
          <h2 className="text-xl font-semibold text-[#e0e0ff]">AI Integration</h2>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-[#e0e0ff] font-medium">Claude Code Authentication</p>
            <p className="text-sm text-[#8888aa]">
              RepoVault uses the Claude Code CLI to power AI Scout and Trending recommendations.
              {authenticated
                ? " Your agent is authenticated and ready."
                : " Click below to authenticate with Anthropic."}
            </p>
          </div>

          {/* Auth Status Indicator */}
          <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
            checking
              ? "bg-gray-500/10 border border-gray-500/20 text-gray-400"
              : authenticated
                ? "bg-green-500/10 border border-green-500/20 text-green-400"
                : "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400"
          }`}>
            {checking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking authentication status...
              </>
            ) : authenticated ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Claude AI is authenticated and ready
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4" />
                Claude AI is not authenticated — AI features are using keyword fallback
              </>
            )}
          </div>

          <div className="flex items-center gap-3 mt-2">
            {!authenticated && (
              <button
                onClick={handleClaudeLogin}
                disabled={loading}
                className={`
                  flex items-center gap-2 px-6 py-2.5 rounded-xl font-medium transition-all
                  ${loading
                    ? "bg-gray-700 text-gray-400 cursor-not-allowed"
                    : "bg-[#b44dff] hover:bg-[#a030ff] text-white shadow-[0_0_20px_rgba(180,77,255,0.2)] hover:shadow-[0_0_25px_rgba(180,77,255,0.4)]"
                  }
                `}
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                {loading ? "Initiating Login..." : "Login to Claude"}
              </button>
            )}
            <button
              onClick={checkAuthStatus}
              disabled={checking}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium border border-gray-700 text-[#8888aa] hover:text-[#e0e0ff] hover:border-gray-600 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
              Check Status
            </button>
          </div>

          {loginUrl && (
            <div className="flex flex-col gap-2 p-4 bg-[#b44dff]/10 border border-[#b44dff]/20 rounded-lg">
              <p className="text-sm text-[#e0e0ff]">Complete authentication by visiting this link:</p>
              <a
                href={loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-[#b44dff] hover:text-[#d080ff] text-sm underline break-all"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                {loginUrl}
              </a>
              <p className="text-xs text-[#8888aa] mt-1">
                After completing login, click &quot;Check Status&quot; above to verify.
              </p>
            </div>
          )}

          {status === "success" && !loginUrl && (
            <div className="flex items-center gap-2 p-3 bg-green-500/10 border border-green-500/20 rounded-lg text-green-400 text-sm">
              <CheckCircle2 className="w-4 h-4" />
              {message}
            </div>
          )}

          {status === "success" && loginUrl && (
            <div className="flex items-center gap-2 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-400 text-sm">
              <AlertCircle className="w-4 h-4" />
              {message}
            </div>
          )}

          {status === "error" && (
            <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">
              <AlertCircle className="w-4 h-4" />
              {message}
            </div>
          )}
        </div>
      </section>

      {/* AI Provider Settings */}
      <section className="bg-[#16162a] border border-gray-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-[#00f0ff]/10 rounded-lg">
            <Brain className="w-5 h-5 text-[#00f0ff]" />
          </div>
          <h2 className="text-xl font-semibold text-[#e0e0ff]">AI Provider</h2>
        </div>
        <p className="text-sm text-[#8888aa] mb-4">
          Configure which AI provider powers PR summaries, code review, issue triage, and other AI features.
          Supports Claude, OpenAI, GitHub Models, OpenRouter, Ollama, and custom endpoints.
        </p>
        <Link
          href="/settings/ai"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-all"
        >
          <Sparkles className="w-4 h-4" />
          Configure AI Provider
        </Link>
      </section>

      {/* Account Info Section */}
      <section className="bg-[#16162a] border border-gray-800 rounded-2xl p-6 opacity-50 select-none">
        <h2 className="text-xl font-semibold text-[#e0e0ff] mb-6">Advanced Settings</h2>
        <p className="text-sm text-[#8888aa]">
          More customization options coming soon, including theme overrides and custom AI model endpoints.
        </p>
      </section>
    </div>
  );
}
