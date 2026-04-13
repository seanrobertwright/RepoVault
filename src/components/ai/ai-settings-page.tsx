"use client";
import { useState, useEffect, useCallback } from "react";
import { useAISettings, useUpdateAISettings, useAIUsage } from "@/hooks/use-ai";
import { LogIn, RefreshCw, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

const PROVIDERS = [
  { value: "none", label: "Disabled" },
  { value: "claude-cli", label: "Claude Code CLI (uses claude -p)" },
  { value: "codex-cli", label: "OpenAI / Codex CLI (auto-detected)" },
  { value: "gemini-cli", label: "Gemini CLI (auto-detected)" },
  { value: "github-copilot", label: "GitHub Copilot (uses gh CLI)" },
  { value: "anthropic", label: "Claude (API Key)" },
  { value: "openai-compat", label: "OpenAI-compatible (API Key)" },
] as const;

const PROVIDER_MODELS: Record<string, string[]> = {
  "claude-cli": ["sonnet", "opus", "haiku"],
  "codex-cli": ["gpt-4o", "gpt-4o-mini", "o3-mini"],
  "gemini-cli": ["gemini-2.0-flash", "gemini-2.5-pro-preview-06-05", "gemini-2.5-flash-preview-05-20"],
  "github-copilot": ["gpt-4o", "gpt-4o-mini", "claude-sonnet-4", "claude-sonnet-4.5", "gemini-2.5-pro", "gpt-4.1"],
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-4-20250506"],
  "openai-compat": ["gpt-4o", "gpt-4o-mini", "custom"],
};

// CLI providers don't need API keys
const CLI_PROVIDERS = new Set(["claude-cli", "codex-cli", "gemini-cli", "github-copilot"]);

const AI_FEATURES = [
  { key: "prSummary", label: "PR Summary Generation" },
  { key: "codeReview", label: "AI Code Review" },
  { key: "commitMessage", label: "AI Commit Messages" },
  { key: "issueTriage", label: "Issue Triage" },
  { key: "semanticSearch", label: "Semantic Search" },
  { key: "failureAnalysis", label: "CI Failure Analysis" },
  { key: "enhancedScout", label: "Enhanced Scout" },
  { key: "activityPatterns", label: "Activity Patterns" },
  { key: "dependencyAnalysis", label: "Dependency Analysis" },
] as const;

export function AISettingsPage() {
  const { data: settings, isLoading } = useAISettings();
  const { data: usage } = useAIUsage();
  const updateSettings = useUpdateAISettings();

  const [provider, setProvider] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [initialized, setInitialized] = useState(false);

  // Sync state from server on first load
  if (settings && !initialized) {
    setProvider(settings.provider);
    setModel(settings.model);
    setEndpointUrl(settings.endpointUrl);
    setFeatures(settings.features || {});
    setInitialized(true);
  }

  const handleSave = () => {
    const data: Record<string, unknown> = { provider, model, endpointUrl, features };
    if (apiKey) data.apiKey = apiKey;
    updateSettings.mutate(data as Parameters<typeof updateSettings.mutate>[0]);
  };

  if (isLoading) {
    return <div className="p-6 text-gray-400">Loading AI settings...</div>;
  }

  const isCLIProvider = CLI_PROVIDERS.has(provider);

  return (
    <div className="p-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-white mb-6">AI Settings</h2>

      {/* Provider Selection */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-300 mb-2">
          Provider
        </label>
        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            setModel(PROVIDER_MODELS[e.target.value]?.[0] ?? "");
          }}
          className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
        >
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {provider !== "none" && (
        <>
          {/* CLI Provider Status + Login */}
          {isCLIProvider && (
            <CLIStatusPanel provider={provider} />
          )}

          {/* API Key (only for non-CLI providers) */}
          {!isCLIProvider && (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                API Key {settings.hasApiKey && <span className="text-green-400">(saved)</span>}
              </label>
              {!settings?.encryptionConfigured ? (
                <div className="p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-lg">
                  <p className="text-sm text-yellow-300">
                    Set <code className="bg-gray-800 px-1 rounded">AI_ENCRYPTION_KEY</code> env var to save API keys.
                    Or use a CLI provider above (no key needed).
                  </p>
                </div>
              ) : (
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={settings.hasApiKey ? "Enter new key to update" : "Enter API key"}
                  className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
                />
              )}
            </div>
          )}

          {/* Model */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Model
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
            >
              {(PROVIDER_MODELS[provider] ?? []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Endpoint (openai-compat only) */}
          {provider === "openai-compat" && (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Custom Endpoint URL
              </label>
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="https://api.openai.com/v1 (leave blank for default)"
                className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
              />
            </div>
          )}

          {/* Feature Toggles */}
          <div className="mb-6">
            <h3 className="text-sm font-medium text-gray-300 mb-3">Features</h3>
            <div className="space-y-2">
              {AI_FEATURES.map((f) => (
                <label key={f.key} className="flex items-center gap-3 text-gray-300">
                  <input
                    type="checkbox"
                    checked={features[f.key] !== false}
                    onChange={(e) =>
                      setFeatures({ ...features, [f.key]: e.target.checked })
                    }
                    className="rounded bg-gray-800 border-gray-600"
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Save Button */}
      <button
        onClick={handleSave}
        disabled={updateSettings.isPending}
        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-md"
      >
        {updateSettings.isPending ? "Saving..." : "Save Settings"}
      </button>

      {updateSettings.isError && (
        <p className="mt-2 text-red-400 text-sm">
          {updateSettings.error.message}
        </p>
      )}

      {updateSettings.isSuccess && (
        <p className="mt-2 text-green-400 text-sm">Settings saved!</p>
      )}

      {/* Usage Stats */}
      {usage && (
        <div className="mt-10 border-t border-gray-700 pt-6">
          <h3 className="text-lg font-medium text-white mb-4">Usage</h3>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Total Requests</div>
              <div className="text-2xl text-white">{usage.totals.requestCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Est. Cost</div>
              <div className="text-2xl text-white">
                ${usage.totals.totalCost.toFixed(4)}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Input Tokens</div>
              <div className="text-2xl text-white">
                {usage.totals.inputTokens.toLocaleString()}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Output Tokens</div>
              <div className="text-2xl text-white">
                {usage.totals.outputTokens.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Recent requests */}
          {usage.records.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-gray-300">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-700">
                    <th className="pb-2">Feature</th>
                    <th className="pb-2">Model</th>
                    <th className="pb-2">Tokens</th>
                    <th className="pb-2">Cost</th>
                    <th className="pb-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.records.slice(0, 20).map((r: Record<string, unknown>) => (
                    <tr key={r.id as number} className="border-b border-gray-800">
                      <td className="py-1">{r.feature as string}</td>
                      <td className="py-1">{r.model as string}</td>
                      <td className="py-1">
                        {((r.inputTokens as number) + (r.outputTokens as number)).toLocaleString()}
                      </td>
                      <td className="py-1">${(r.costEstimate as number).toFixed(4)}</td>
                      <td className="py-1">
                        {new Date(r.createdAt as string).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- CLI Status Panel ---

const CLI_MAP: Record<string, { key: string; name: string; description: string; envVar?: string }> = {
  "claude-cli": {
    key: "claude",
    name: "Claude Code CLI",
    description: "Uses claude -p subprocess. Requires Claude Code to be installed and authenticated. In Docker, set CLAUDE_OAUTH_CREDENTIALS in your environment.",
  },
  "codex-cli": {
    key: "codex",
    name: "Codex CLI (OpenAI)",
    description: "Uses OAuth credentials or API key. In Docker, set OPENAI_API_KEY in your environment.",
    envVar: "OPENAI_API_KEY",
  },
  "gemini-cli": {
    key: "gemini",
    name: "Gemini CLI",
    description: "Uses OAuth credentials or API key. In Docker, set GOOGLE_GENERATIVE_AI_API_KEY in your environment.",
    envVar: "GOOGLE_GENERATIVE_AI_API_KEY",
  },
  "github-copilot": {
    key: "github",
    name: "GitHub Copilot",
    description: "Uses GitHub CLI (gh) authentication. In Docker, set GH_TOKEN in your environment.",
    envVar: "GH_TOKEN",
  },
};

function CLIStatusPanel({ provider }: { provider: string }) {
  const cli = CLI_MAP[provider];
  const [status, setStatus] = useState<{
    checking: boolean;
    available: boolean;
    authenticated: boolean;
    error?: string;
  }>({ checking: true, available: false, authenticated: false });
  const [loginPending, setLoginPending] = useState(false);
  const [loginMessage, setLoginMessage] = useState<string | null>(null);
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [authCode, setAuthCode] = useState("");
  const [codeSubmitting, setCodeSubmitting] = useState(false);

  const checkStatus = useCallback(async () => {
    if (!cli) return;
    setStatus((s) => ({ ...s, checking: true }));
    try {
      const res = await fetch("/api/ai/cli-status");
      if (res.ok) {
        const data = await res.json();
        const cliStatus = data[cli.key];
        setStatus({
          checking: false,
          available: cliStatus?.available ?? false,
          authenticated: cliStatus?.authenticated ?? false,
          error: cliStatus?.error,
        });
      } else {
        setStatus({ checking: false, available: false, authenticated: false, error: "Failed to check" });
      }
    } catch {
      setStatus({ checking: false, available: false, authenticated: false, error: "Failed to check" });
    }
  }, [cli]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const handleLogin = async () => {
    if (!cli) return;

    // For Claude CLI: show credential paste instructions
    if (cli.key === "claude" && !status.available) {
      setShowCodeInput(true);
      setLoginMessage("Claude Code CLI not found. If running in Docker, paste your credentials JSON below.");
      return;
    }

    // For other CLIs: if not available at all, show env var fallback hint
    if (cli.envVar && !status.available) {
      setLoginMessage(`${cli.name} not reachable. Try the interactive login below, or set ${cli.envVar} in your docker-compose environment as a fallback.`);
    }

    setLoginPending(true);
    setLoginMessage(null);
    try {
      const res = await fetch("/api/ai/cli-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cli: cli.key }),
      });
      const data = await res.json();
      if (res.ok) {
        setLoginMessage(data.message || "Login started. Complete in your browser.");
        if (data.userCode) {
          setDeviceCode(data.userCode);
        }
        if (data.url) {
          window.open(data.url, "_blank");
          // Only show manual code input for non-device-auth flows
          if (!data.userCode) {
            setShowCodeInput(true);
          }
        }
      } else {
        setLoginMessage(data.error || "Login failed");
      }
    } catch {
      // If the agent is unreachable, show the manual credential flow
      setShowCodeInput(true);
      setLoginMessage("Could not reach AI agent service. You can paste credentials manually below.");
    } finally {
      setLoginPending(false);
    }
  };

  const handleSubmitCode = async () => {
    if (!authCode.trim()) return;
    setCodeSubmitting(true);

    // Detect if input is credentials JSON vs OAuth code
    const trimmed = authCode.trim();
    const isJson = trimmed.startsWith("{");

    try {
      const res = await fetch("/api/settings/claude-login", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isJson ? { credentials: trimmed } : { code: trimmed }),
      });
      const data = await res.json();
      if (data.success) {
        setLoginMessage(data.message || "Credentials saved successfully.");
        setShowCodeInput(false);
        setAuthCode("");
        setTimeout(() => checkStatus(), 1500);
      } else {
        setLoginMessage(data.error || "Failed to submit.");
      }
    } catch {
      setLoginMessage("Failed to submit authentication.");
    }
    setCodeSubmitting(false);
  };

  if (!cli) return null;

  return (
    <div className="mb-6 space-y-3">
      <p className="text-sm text-gray-400">{cli.description}</p>

      {/* Status */}
      <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
        status.checking
          ? "bg-gray-800 border border-gray-700 text-gray-400"
          : status.authenticated
            ? "bg-green-900/20 border border-green-700/30 text-green-300"
            : status.available
              ? "bg-yellow-900/20 border border-yellow-700/30 text-yellow-300"
              : "bg-red-900/20 border border-red-700/30 text-red-300"
      }`}>
        {status.checking ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Checking {cli.name} status...
          </>
        ) : status.authenticated ? (
          <>
            <CheckCircle2 className="w-4 h-4" />
            {cli.name} is authenticated and ready
          </>
        ) : status.available ? (
          <>
            <AlertCircle className="w-4 h-4" />
            {cli.name} found but not authenticated
          </>
        ) : (
          <>
            <AlertCircle className="w-4 h-4" />
            {status.error || `${cli.name} not found`}
          </>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-3">
        {!status.authenticated && !status.checking && (
          <button
            onClick={handleLogin}
            disabled={loginPending}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded-md hover:bg-purple-600/30 disabled:opacity-50"
          >
            {loginPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            {loginPending ? "Starting..." : `Login to ${cli.name}`}
          </button>
        )}
        <button
          onClick={checkStatus}
          disabled={status.checking}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-gray-700 text-gray-400 rounded-md hover:text-white hover:border-gray-600 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${status.checking ? "animate-spin" : ""}`} />
          Check Status
        </button>
      </div>

      {/* Login Message */}
      {loginMessage && (
        <div className="p-3 bg-blue-900/20 border border-blue-700/30 rounded-lg text-sm text-blue-300">
          {loginMessage}
        </div>
      )}

      {/* Device Code Display */}
      {deviceCode && (
        <div className="p-4 bg-purple-900/20 border border-purple-700/30 rounded-lg text-center space-y-2">
          <p className="text-sm text-gray-300">Enter this code in your browser:</p>
          <p className="text-2xl font-mono font-bold text-white tracking-widest">{deviceCode}</p>
          <p className="text-xs text-gray-500">After confirming, click &ldquo;Check Status&rdquo; to verify.</p>
        </div>
      )}

      {/* Auth Code / Credentials Input */}
      {showCodeInput && (
        <div className="p-4 bg-gray-800/50 border border-gray-700 rounded-lg space-y-3">
          <p className="text-sm text-gray-300">
            Paste the authentication code from the browser, or paste the full credentials JSON from <code className="text-xs bg-gray-900 px-1 py-0.5 rounded">~/.claude/.credentials.json</code> on your host machine:
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={authCode}
              onChange={(e) => setAuthCode(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSubmitCode(); }}
              placeholder="Paste auth code or credentials JSON..."
              className="flex-1 px-3 py-2 text-sm bg-gray-900 border border-gray-600 rounded-md text-gray-200 placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500 font-mono"
            />
            <button
              onClick={handleSubmitCode}
              disabled={codeSubmitting || !authCode.trim()}
              className="px-4 py-2 text-sm bg-purple-600/30 border border-purple-500/40 text-purple-300 rounded-md hover:bg-purple-600/40 disabled:opacity-50"
            >
              {codeSubmitting ? "Submitting..." : "Submit"}
            </button>
          </div>
          <p className="text-xs text-gray-500">
            Tip: Run <code className="bg-gray-900 px-1 py-0.5 rounded">claude auth login</code> on your host, then copy the contents of <code className="bg-gray-900 px-1 py-0.5 rounded">~/.claude/.credentials.json</code>
          </p>
        </div>
      )}
    </div>
  );
}
