import type { AIProvider, AIProviderConfig } from "./types";
import { createAnthropicProvider } from "./providers/anthropic";
import { createGitHubModelsProvider } from "./providers/github-models";
import { createOpenAICompatProvider } from "./providers/openai-compat";

export function createAIProvider(config: AIProviderConfig): AIProvider | null {
  if (!config.apiKey || config.provider === "none") {
    return null;
  }

  switch (config.provider) {
    case "anthropic":
      return createAnthropicProvider(config.apiKey, config.model);
    case "github-models":
      return createGitHubModelsProvider(config.apiKey, config.model);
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
