import { createOpenAICompatProvider } from "./openai-compat";
import type { AIProvider } from "../types";

const GITHUB_MODELS_BASE_URL = "https://models.inference.ai.azure.com";

export function createGitHubModelsProvider(
  githubToken: string,
  model: string
): AIProvider {
  return createOpenAICompatProvider(githubToken, model, GITHUB_MODELS_BASE_URL);
}
