import type { AIProvider, AIProviderConfig } from "./types";
import { getProviderDescriptor } from "./provider-registry";
import { createAnthropicProvider } from "./providers/anthropic";
import { createGitHubCopilotProvider } from "./providers/github-copilot";
import { createOpenAICompatProvider } from "./providers/openai-compat";
import { createCodexCLIProvider } from "./providers/codex-cli";
import { createGeminiCLIProvider } from "./providers/gemini-cli";
import { createClaudeCLIProvider } from "./providers/claude-cli";

export async function createAIProvider(
  config: AIProviderConfig
): Promise<AIProvider | null> {
  if (config.provider === "none") {
    return null;
  }

  // Registry is the single source of provider identity (D-05). Unknown ids
  // (no descriptor) cannot be constructed.
  const descriptor = getProviderDescriptor(config.provider);
  if (!descriptor) {
    return null;
  }

  // D-04 execution-path backstop (CR-01): even if a stale DB row survives a
  // local->remote redeploy (or bypasses the PUT gate), a provider that is not
  // available in remote mode must NOT be constructable on an internet-reachable
  // host. This is server-only code, so reading DEPLOYMENT_MODE here is safe (the
  // registry itself never reads env). The PUT handler is the primary gate; this
  // is defense in depth on the execution path.
  const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local";
  if (mode === "remote" && !descriptor.availableInRemote) {
    return null;
  }

  // CLI providers don't need an API key — the branch is entered off the
  // descriptor flag, then dispatched to the matching CLI create function.
  if (descriptor.isCliProvider) {
    switch (config.provider) {
      case "claude-cli":
        return createClaudeCLIProvider(config.model);
      case "codex-cli":
        return createCodexCLIProvider(config.model);
      case "gemini-cli":
        return createGeminiCLIProvider(config.model);
      case "github-copilot":
        return createGitHubCopilotProvider(config.model);
      default:
        return null;
    }
  }

  // Only providers that require a key are null-gated on an empty key.
  // Keyless providers (e.g. Local AI, requiresApiKey === false) fall through
  // and receive the descriptor placeholder key below.
  if (descriptor.requiresApiKey && !config.apiKey) {
    return null;
  }

  switch (config.provider) {
    case "anthropic":
      return createAnthropicProvider(config.apiKey, config.model);
    case "openai-compat":
    case "openrouter":
    case "local":
      // OpenRouter and Local AI ride the existing openai-compat adapter
      // (D-00a — no new adapter). Local AI injects the placeholder key
      // ("ollama") so a blank key still constructs (Pitfall 1).
      return createOpenAICompatProvider(
        config.apiKey || descriptor.placeholderKey || "",
        config.model,
        config.endpointUrl || descriptor.defaultEndpoint
      );
    default:
      return null;
  }
}
