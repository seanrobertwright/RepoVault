"use client";
import { useState, useId } from "react";
import { useAISettings, useUpdateAISettings, useAIUsage, useCliStatuses } from "@/hooks/use-ai";
import { RefreshCw, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import type {
  AiSettingsChange,
  CliProviderStatus,
  CliState,
  ProviderDescriptor,
} from "@/generated/api-types";

/** What the provider list adds to a provider whose program can't answer. */
const STATE_WORDS: Record<CliState, string> = {
  ready: "",
  notInstalled: "not installed",
  notSignedIn: "not signed in",
  unusable: "unavailable",
  off: "off",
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
  const cli = useCliStatuses();

  const formId = useId();
  const [provider, setProvider] = useState("");
  const [chatProvider, setChatProvider] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [initialized, setInitialized] = useState(false);

  // Sync state from server on first load
  if (settings && !initialized) {
    setProvider(settings.provider);
    setChatProvider(settings.chatProvider);
    setModel(settings.model);
    setEndpointUrl(settings.endpointUrl);
    setFeatures(settings.features || {});
    setInitialized(true);
  }

  const handleSave = () => {
    const data: AiSettingsChange = { provider, model, endpointUrl, features };
    if (apiKey) data.apiKey = apiKey;
    if (chatProviders.length > 0) data.chatProvider = chatProvider;
    updateSettings.mutate(data);
  };

  // WR-02: also guard on a missing `settings`. On a fetch error useAISettings
  // returns isLoading=false with settings=undefined; without this guard the
  // provider!=="none" block renders and the non-optional `settings.hasApiKey`
  // dereferences (lines below) crash the whole settings page.
  if (isLoading || !settings) {
    return <div className="p-6 text-gray-400">Loading AI settings...</div>;
  }

  // Server-filtered list (D-04): the client renders exactly what the server sent. A
  // provider that answers only in Scout chat, such as Antigravity on desktop, is chosen
  // on its own, and everything else keeps the main provider.
  const availableProviders: ProviderDescriptor[] = settings.availableProviders.filter((p) => !p.chatOnly);
  const chatProviders: ProviderDescriptor[] = settings.availableProviders.filter((p) => p.chatOnly);
  const chatDescriptor = chatProviders.find((p) => p.id === chatProvider);
  const descriptorOf = (id: string) => availableProviders.find((p) => p.id === id);
  const descriptor = descriptorOf(provider);
  const isCLIProvider = !!descriptor?.isCliProvider;
  const statusOf = (id: string) => cli.statuses?.providers.find((status) => status.id === id);
  // A provider that runs a program can be chosen only while it's ready. The one already
  // chosen stays in the list, so the choice still shows.
  const unavailable = (p: ProviderDescriptor, chosen = provider) =>
    p.isCliProvider && p.id !== chosen && statusOf(p.id)?.state !== "ready";
  // On the web, the programs are off unless exactly one person may sign in. Say why once.
  const offReason = cli.statuses?.providers.find((status) => status.state === "off")?.message;
  const optionLabel = (p: ProviderDescriptor) => {
    const state = p.isCliProvider ? statusOf(p.id)?.state : undefined;
    return state && state !== "ready" ? `${p.label} (${STATE_WORDS[state]})` : p.label;
  };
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
            <option key={p.id} value={p.id} disabled={unavailable(p)}>
              {optionLabel(p)}
            </option>
          ))}
        </select>
      </div>

      {chatProviders.length > 0 && (
        <div className="mb-6">
          <label htmlFor={`${formId}-chat-provider`} className="block text-sm font-medium text-gray-300 mb-2">
            Scout chat provider
          </label>
          <select id={`${formId}-chat-provider`}
            aria-describedby={`${formId}-chat-provider-help`}
            value={chatProvider}
            onChange={(e) => setChatProvider(e.target.value)}
            className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
          >
            <option value="">Same as Provider</option>
            {chatProviders.map((p) => (
              <option key={p.id} value={p.id} disabled={unavailable(p, settings.chatProvider)}>
                {optionLabel(p)}
              </option>
            ))}
          </select>
          <p id={`${formId}-chat-provider-help`} className="mt-1 text-xs text-muted-foreground">
            Experimental providers answer only in Scout chat. Everything else uses the provider above.
          </p>
          {chatDescriptor && (
            <div className="mt-3">
              <CLIStatusPanel
                descriptor={chatDescriptor}
                status={statusOf(chatDescriptor.id)}
                failed={cli.failed}
                refreshing={cli.refreshing}
                onRefresh={cli.refresh}
              />
            </div>
          )}
        </div>
      )}

      {offReason && (
        <p className="-mt-4 mb-6 text-xs text-muted-foreground">{offReason}</p>
      )}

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
          {/* A provider that runs a program: whether it's ready, and what fixes it */}
          {isCLIProvider && descriptor && (
            <CLIStatusPanel
              descriptor={descriptor}
              status={statusOf(descriptor.id)}
              failed={cli.failed}
              refreshing={cli.refreshing}
              onRefresh={cli.refresh}
            />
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

/**
 * Whether a provider that runs a program on the server's computer can answer. When it
 * can't, it shows why and the exact command that fixes it, which the user runs there
 * themselves: RepoVault never signs a program in.
 */
function CLIStatusPanel({
  descriptor,
  status,
  failed,
  refreshing,
  onRefresh,
}: {
  descriptor: ProviderDescriptor;
  status: CliProviderStatus | undefined;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const ready = status?.state === "ready";
  const tone = !status
    ? "bg-gray-800 border border-gray-700 text-gray-400"
    : ready
      ? "bg-green-900/20 border border-green-700/30 text-green-300"
      : status.state === "notSignedIn"
        ? "bg-yellow-900/20 border border-yellow-700/30 text-yellow-300"
        : "bg-red-900/20 border border-red-700/30 text-red-300";

  return (
    <div className="mb-6 space-y-3">
      {descriptor.cliDescription && (
        <p className="text-sm text-gray-400">{descriptor.cliDescription}</p>
      )}

      <div role="status" className={`flex items-center gap-2 p-3 rounded-lg text-sm ${tone}`}>
        {!status ? (
          failed ? (
            <>
              <AlertCircle className="w-4 h-4" aria-hidden="true" />
              <span>{descriptor.shortLabel}&apos;s status can&apos;t be checked.</span>
            </>
          ) : (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Checking {descriptor.shortLabel}…</span>
            </>
          )
        ) : (
          <>
            {ready ? (
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{status.message}</span>
          </>
        )}
      </div>

      {status?.command && (
        <div className="p-3 bg-gray-800/50 border border-gray-700 rounded-lg space-y-2">
          <p className="text-sm text-gray-300">
            Run this on the computer RepoVault runs on, then refresh:
          </p>
          <code className="block text-sm bg-gray-900 px-2 py-1 rounded font-mono text-gray-200">
            {status.command}
          </code>
        </div>
      )}

      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        aria-label="Refresh status"
        className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-gray-700 text-gray-400 rounded-md hover:text-white hover:border-gray-600 disabled:opacity-50"
      >
        <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
        Refresh
      </button>
    </div>
  );
}
