"use client";
import { useState, useEffect, useMemo, useId } from "react";
import { useAISettings, useUpdateAISettings, useAIUsage } from "@/hooks/use-ai";
import { useTimer } from "@/hooks/use-timer";
import { LogIn, RefreshCw, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import type { AiSettingsChange, ProviderDescriptor } from "@/generated/api-types";

// The /api/ai/cli-status endpoint keys its response by these short ids. This is
// an API-response shape (not provider identity), so it stays a local lookup
// distinct from the registry descriptors.
const CLI_STATUS_KEYS: Record<string, string> = {
  "claude-cli": "claude",
  "codex-cli": "codex",
  "gemini-cli": "gemini",
  "github-copilot": "github",
};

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

  const formId = useId();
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
    const data: AiSettingsChange = { provider, model, endpointUrl, features };
    if (apiKey) data.apiKey = apiKey;
    updateSettings.mutate(data);
  };

  // WR-02: also guard on a missing `settings`. On a fetch error useAISettings
  // returns isLoading=false with settings=undefined; without this guard the
  // provider!=="none" block renders and the non-optional `settings.hasApiKey`
  // dereferences (lines below) crash the whole settings page.
  if (isLoading || !settings) {
    return <div className="p-6 text-gray-400">Loading AI settings...</div>;
  }

  // Server-filtered list (D-04): the client renders exactly what the server sent.
  const availableProviders: ProviderDescriptor[] = settings.availableProviders;
  const descriptorOf = (id: string) => availableProviders.find((p) => p.id === id);
  const descriptor = descriptorOf(provider);
  const isCLIProvider = !!descriptor?.isCliProvider;
  // The saved provider still needs a key of the user's own: keys aren't shared between
  // people, and a key from the server's environment doesn't cover it.
  const needsOwnKey =
    provider === settings.provider &&
    descriptor?.requiresApiKey === true &&
    !settings.hasApiKey &&
    !settings.hasDefaultKey;

  return (
    <div className="p-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-white mb-6">AI Settings</h2>

      {/* Provider Selection */}
      <div className="mb-6">
        <label htmlFor={`${formId}-provider`} className="block text-sm font-medium text-gray-300 mb-2">
          Provider
        </label>
        <select id={`${formId}-provider`}
          value={provider}
          onChange={(e) => {
            const next = e.target.value;
            setProvider(next);
            const d = descriptorOf(next);
            // Prefill default model + endpoint from the registry (both editable).
            setModel(d?.defaultModel ?? "");
            setEndpointUrl(d?.defaultEndpoint ?? "");
          }}
          className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
        >
          {availableProviders.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {settings.movedFromGeminiCli && provider === "gemini" && (
        <div role="status" className="mb-6 p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-lg text-sm text-yellow-300">
          The Gemini CLI provider is no longer available, so your settings moved to Gemini (API Key).
          Enter your Gemini API key below to keep using it.
        </div>
      )}
      {needsOwnKey && !settings.movedFromGeminiCli && (
        <div role="status" className="mb-6 p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-lg text-sm text-yellow-300">
          Enter your own API key for this provider. Each person on this RepoVault uses their own key,
          and AI features stay off for you until you save one.
        </div>
      )}

      {provider !== "none" && (
        <>
          {/* CLI Provider Status + Login */}
          {isCLIProvider && descriptor && (
            <CLIStatusPanel descriptor={descriptor} />
          )}

          {/* API Key (only for non-CLI providers). Local AI is keyless — the field
              stays optional and Save is never blocked (UI-SPEC interaction contract 3). */}
          {!isCLIProvider && (
            <div className="mb-6">
              <label htmlFor={`${formId}-api-key`} className="block text-sm font-medium text-gray-300 mb-2">
                API Key
                {descriptor?.requiresApiKey === false && (
                  <span className="text-gray-500"> (optional)</span>
                )}
                {settings.hasApiKey && provider === settings.provider && (
                  <span className="text-green-400"> (saved)</span>
                )}
              </label>
              {descriptor?.requiresApiKey === false ? (
                <p className="text-sm text-muted-foreground">
                  No API key needed. Make sure your local server (Ollama / LM Studio) is
                  running at the endpoint above.
                </p>
              ) : (
                <>
                  {settings.hasDefaultKey && !settings.hasApiKey && provider === settings.provider && (
                    <p className="mb-2 text-xs text-muted-foreground">
                      The server&apos;s own key is used until you save one of yours.
                    </p>
                  )}
                  <input
                    id={`${formId}-api-key`}
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={settings.hasApiKey ? "Enter new key to update" : "Enter API key"}
                    className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
                  />
                  {provider === "openrouter" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Enter your OpenRouter API key. Uses the OpenAI-compatible endpoint above.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Model — free-text for providers without a fixed catalog (openrouter/local) */}
          <div className="mb-6">
            <label htmlFor={`${formId}-model`} className="block text-sm font-medium text-gray-300 mb-2">
              Model
            </label>
            {descriptor?.models ? (
              <select id={`${formId}-model`}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
              >
                {descriptor.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  id={`${formId}-model`}
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={provider === "openrouter" ? "openai/gpt-4o-mini" : "llama3.1"}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {provider === "openrouter"
                    ? "Any OpenRouter model slug (provider/model)."
                    : "The model name you have pulled locally (e.g. ollama pull llama3.1)."}
                </p>
              </>
            )}
          </div>

          {/* Endpoint URL — exposed for openai-compat / openrouter / local */}
          {descriptor?.endpointEditable && (
            <div className="mb-6">
              <label htmlFor={`${formId}-endpoint`} className="block text-sm font-medium text-gray-300 mb-2">
                {provider === "openai-compat" ? "Custom Endpoint URL" : "Endpoint URL"}
              </label>
              <input id={`${formId}-endpoint`}
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder={
                  descriptor.defaultEndpoint ??
                  "https://api.openai.com/v1 (leave blank for default)"
                }
                className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Prefilled with the default endpoint — edit only if your server runs elsewhere.
              </p>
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
                ${(usage.totals.totalCost ?? 0).toFixed(4)}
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
                  {usage.records.slice(0, 20).map((r) => (
                    <tr key={r.id} className="border-b border-gray-800">
                      <td className="py-1">{r.feature}</td>
                      <td className="py-1">{r.model}</td>
                      <td className="py-1">
                        {(r.inputTokens + r.outputTokens).toLocaleString()}
                      </td>
                      <td className="py-1">${(r.costEstimate ?? 0).toFixed(4)}</td>
                      <td className="py-1">
                        {new Date(r.createdAt).toLocaleDateString()}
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

function CLIStatusPanel({ descriptor }: { descriptor: ProviderDescriptor }) {
  // Build the panel's view model from the server's descriptor (identity, copy,
  // env var) plus the cli-status API key — no local provider map remains.
  // Memoize on the descriptor's fields so `cli` keeps a stable identity across
  // renders. Rebuilding this object literal every render made the effect
  // that checks the status fire on every render → infinite setState loop.
  const { id, shortLabel, cliDescription, cliEnvVar } = descriptor;
  const cli = useMemo(() => {
    const statusKey = CLI_STATUS_KEYS[id];
    return statusKey
      ? {
          key: statusKey,
          name: shortLabel,
          description: cliDescription ?? "",
          envVar: cliEnvVar ?? undefined,
        }
      : null;
  }, [id, shortLabel, cliDescription, cliEnvVar]);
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

  // Raised to check again
  const [checkCount, setCheckCount] = useState(0);
  const checkAgain = () => setCheckCount((count) => count + 1);
  const startCheckTimer = useTimer();

  useEffect(() => {
    let cancelled = false;
    async function checkStatus() {
      if (!cli) return;
      setStatus((s) => ({ ...s, checking: true }));
      const failed = { checking: false, available: false, authenticated: false, error: "Failed to check" };
      try {
        const res = await fetch("/api/ai/cli-status");
        const data = res.ok ? await res.json() : null;
        if (cancelled) return;
        const cliStatus = data?.[cli.key];
        setStatus(
          data
            ? {
                checking: false,
                available: cliStatus?.available ?? false,
                authenticated: cliStatus?.authenticated ?? false,
                error: cliStatus?.error,
              }
            : failed
        );
      } catch {
        if (!cancelled) setStatus(failed);
      }
    }
    checkStatus();
    return () => {
      cancelled = true;
    };
  }, [cli, checkCount]);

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
        startCheckTimer(checkAgain, 1500);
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
          onClick={checkAgain}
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
