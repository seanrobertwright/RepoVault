"use client";
import { useState } from "react";
import { useAISettings, useUpdateAISettings, useAIUsage } from "@/hooks/use-ai";

const PROVIDERS = [
  { value: "none", label: "Disabled" },
  { value: "claude-cli", label: "Claude Code CLI (uses claude -p)" },
  { value: "codex-cli", label: "OpenAI / Codex CLI (auto-detected)" },
  { value: "gemini-cli", label: "Gemini CLI (auto-detected)" },
  { value: "anthropic", label: "Claude (API Key)" },
  { value: "github-models", label: "GitHub Models (API Key)" },
  { value: "openai-compat", label: "OpenAI-compatible (API Key)" },
] as const;

const PROVIDER_MODELS: Record<string, string[]> = {
  "claude-cli": ["sonnet", "opus", "haiku"],
  "codex-cli": ["gpt-4o", "gpt-4o-mini", "o3-mini"],
  "gemini-cli": ["gemini-2.0-flash", "gemini-2.5-pro-preview-06-05", "gemini-2.5-flash-preview-05-20"],
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-4-20250506"],
  "github-models": ["gpt-4o", "gpt-4o-mini", "Mistral-large"],
  "openai-compat": ["gpt-4o", "gpt-4o-mini", "custom"],
};

// CLI providers don't need API keys
const CLI_PROVIDERS = new Set(["claude-cli", "codex-cli", "gemini-cli"]);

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
          {/* CLI Provider Info */}
          {isCLIProvider && (
            <div className="mb-6 p-3 bg-green-900/20 border border-green-700/30 rounded-lg">
              <p className="text-sm text-green-300">
                {provider === "claude-cli"
                  ? "Uses the Claude Code CLI (claude -p) subprocess. Requires Claude Code to be installed and authenticated. Uses your Max/Pro subscription."
                  : provider === "codex-cli"
                    ? "Using credentials from Codex CLI (~/.codex/auth.json). No API key needed."
                    : "Using credentials from Gemini CLI (~/.gemini/oauth_creds.json). No API key needed."}
              </p>
            </div>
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
