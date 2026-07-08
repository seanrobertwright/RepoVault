import type { AIProviderType } from "./types";

/**
 * Single authoritative descriptor for one AI provider (D-05).
 *
 * PROVIDER_REGISTRY below is the ONE source of provider identity; the factory,
 * `isConfigured`, and every UI map read from it instead of keeping their own
 * literal tables. This module is imported by both server (factory/route) and
 * client (settings component) code, so it MUST carry zero secrets and MUST NOT
 * read any environment variable — the `DEPLOYMENT_MODE` read happens server-side
 * in the settings route (Plan 05).
 */
export interface ProviderDescriptor {
  /** Persisted value; stays "github-copilot" per D-00c (no rename, no migration). */
  id: AIProviderType;
  /** Full dropdown label. */
  label: string;
  /** Short label for the status indicator (PROVIDER_SHORT). */
  shortLabel: string;
  /** OpenRouter/Local prefill; undefined for fixed-endpoint providers. */
  defaultEndpoint?: string;
  /** Default model slug used when the user has not chosen one. */
  defaultModel: string;
  /** Enum for fixed catalogs; undefined => free-text entry (OpenRouter/Local). */
  models?: string[];
  authType: "apiKey" | "cli" | "none";
  /** Drives CLIStatusPanel + factory CLI short-circuit. */
  isCliProvider: boolean;
  /** D-04 remote gate: false for every CLI provider. */
  availableInRemote: boolean;
  /** Drives factory null-gate + isConfigured. */
  requiresApiKey: boolean;
  /** Dummy key for keyless local providers, e.g. "ollama" (Pitfall 1). */
  placeholderKey?: string;
  /** True for openai-compat, openrouter, local — exposes the endpoint field. */
  endpointEditable: boolean;
  /** Replaces CLI_MAP description. */
  cliDescription?: string;
  /** Replaces CLI_MAP envVar. */
  cliEnvVar?: string;
}

/**
 * One descriptor per AIProviderType member (9 total). `id: AIProviderType` typing
 * plus `npm run type-check` guarantees no registry id drifts outside the union.
 */
export const PROVIDER_REGISTRY: ProviderDescriptor[] = [
  {
    id: "none",
    label: "Disabled",
    shortLabel: "Disabled",
    defaultModel: "",
    authType: "none",
    isCliProvider: false,
    availableInRemote: true,
    requiresApiKey: false,
    endpointEditable: false,
  },
  {
    id: "anthropic",
    label: "Claude (API Key)",
    shortLabel: "Claude",
    defaultModel: "claude-sonnet-4-20250514",
    models: ["claude-sonnet-4-20250514", "claude-haiku-4-20250506"],
    authType: "apiKey",
    isCliProvider: false,
    availableInRemote: true,
    requiresApiKey: true,
    endpointEditable: false,
  },
  {
    id: "openai-compat",
    label: "OpenAI-compatible (API Key)",
    shortLabel: "OpenAI",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o", "gpt-4o-mini", "custom"],
    authType: "apiKey",
    isCliProvider: false,
    availableInRemote: true,
    requiresApiKey: true,
    endpointEditable: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter (API Key)",
    shortLabel: "OpenRouter",
    defaultEndpoint: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    authType: "apiKey",
    isCliProvider: false,
    availableInRemote: true,
    requiresApiKey: true,
    endpointEditable: true,
  },
  {
    id: "local",
    label: "Local AI (Ollama / LM Studio)",
    shortLabel: "Local AI",
    defaultEndpoint: "http://localhost:11434/v1",
    defaultModel: "llama3.1",
    authType: "none",
    isCliProvider: false,
    availableInRemote: true,
    requiresApiKey: false,
    placeholderKey: "ollama",
    endpointEditable: true,
  },
  {
    id: "codex-cli",
    label: "OpenAI Codex CLI (requires OpenAI API key)",
    shortLabel: "Codex",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o", "gpt-4o-mini", "o3-mini"],
    authType: "cli",
    isCliProvider: true,
    availableInRemote: false,
    requiresApiKey: false,
    endpointEditable: false,
    cliDescription:
      "Requires a real OpenAI API key. ChatGPT subscription tokens are not supported. Set `OPENAI_API_KEY` in your environment, or the `OPENAI_API_KEY` field in `~/.codex/auth.json`.",
    cliEnvVar: "OPENAI_API_KEY",
  },
  {
    id: "gemini-cli",
    label: "Gemini CLI (auto-detected)",
    shortLabel: "Gemini",
    defaultModel: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    authType: "cli",
    isCliProvider: true,
    availableInRemote: false,
    requiresApiKey: false,
    endpointEditable: false,
    cliDescription:
      "Uses OAuth credentials or API key. In Docker, set GOOGLE_GENERATIVE_AI_API_KEY in your environment.",
    cliEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY",
  },
  {
    id: "claude-cli",
    label: "Claude Code CLI (uses claude -p)",
    shortLabel: "Claude",
    defaultModel: "sonnet",
    models: ["sonnet", "opus", "haiku"],
    authType: "cli",
    isCliProvider: true,
    availableInRemote: false,
    requiresApiKey: false,
    endpointEditable: false,
    cliDescription:
      "Uses claude -p subprocess. Requires Claude Code to be installed and authenticated. In Docker, set CLAUDE_OAUTH_CREDENTIALS in your environment.",
  },
  {
    id: "github-copilot",
    label: "GitHub Models",
    shortLabel: "GitHub Models",
    defaultModel: "gpt-4o-mini",
    models: [
      "gpt-4o",
      "gpt-4o-mini",
      "claude-sonnet-4",
      "claude-sonnet-4.5",
      "gemini-2.5-pro",
      "gpt-4.1",
    ],
    authType: "cli",
    isCliProvider: true,
    availableInRemote: false,
    requiresApiKey: false,
    endpointEditable: false,
    cliDescription:
      "Uses GitHub CLI (gh) authentication. In Docker, set GH_TOKEN in your environment.",
    cliEnvVar: "GH_TOKEN",
  },
];

/**
 * Pure remote-mode gate (D-04). Never reads env — the caller resolves the mode
 * from `DEPLOYMENT_MODE` server-side and passes it in. In "local" mode every
 * descriptor is returned; in "remote" mode CLI providers are excluded.
 */
export function filterProvidersForMode(
  mode: "local" | "remote",
): ProviderDescriptor[] {
  return PROVIDER_REGISTRY.filter((p) => mode === "local" || p.availableInRemote);
}

/** Lookup helper consumed by the factory, isConfigured, and the UI. */
export function getProviderDescriptor(
  id: string,
): ProviderDescriptor | undefined {
  return PROVIDER_REGISTRY.find((p) => p.id === id);
}
