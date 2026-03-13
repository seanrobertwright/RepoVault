"use client";

import { useState } from "react";
import { LogIn, CheckCircle2, AlertCircle, Loader2, Sparkles } from "lucide-react";

export function SettingsClient() {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const handleClaudeLogin = async () => {
    setLoading(true);
    setStatus("idle");
    setMessage("");

    try {
      const res = await fetch("/api/settings/claude-login", { method: "POST" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to initiate login");

      setStatus("success");
      setMessage("Claude login window opened. Please complete the authentication in your browser.");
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
              RepoVault uses the local Claude Code CLI to power repository recommendations. 
              Click below to authenticate your machine with Anthropic.
            </p>
          </div>

          <div className="mt-2">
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
              {loading ? "Opening Window..." : "Login to Claude Code"}
            </button>
          </div>

          {status === "success" && (
            <div className="flex items-center gap-2 p-3 bg-green-500/10 border border-green-500/20 rounded-lg text-green-400 text-sm">
              <CheckCircle2 className="w-4 h-4" />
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
