import type { AIProvider, AIProviderConfig } from "./types";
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

  // CLI providers don't need an API key
  if (config.provider === "claude-cli") {
    return createClaudeCLIProvider(config.model);
  }

  if (config.provider === "codex-cli") {
    return createCodexCLIProvider(config.model);
  }

  if (config.provider === "gemini-cli") {
    return createGeminiCLIProvider(config.model);
  }

  if (config.provider === "github-copilot") {
    return createGitHubCopilotProvider(config.model);
  }

  // API key providers require a key
  if (!config.apiKey) {
    return null;
  }

  switch (config.provider) {
    case "anthropic":
      return createAnthropicProvider(config.apiKey, config.model);
    case "openai-compat":
      return createOpenAICompatProvider(
        config.apiKey,
        config.model,
        config.endpointUrl || undefined
      );
    default:
      return null;
  }
}
