import { execFile } from "child_process";
import { promisify } from "util";
import { createOpenAICompatProvider } from "./openai-compat";
import type { AIProvider } from "../types";

const execFileAsync = promisify(execFile);

const GITHUB_MODELS_BASE_URL = "https://models.inference.ai.azure.com";

async function getGhToken(): Promise<string> {
  const { stdout } = await execFileAsync("gh", ["auth", "token"], {
    timeout: 5000,
    encoding: "utf-8",
  });
  return stdout.trim();
}

export async function createGitHubCopilotProvider(
  model: string
): Promise<AIProvider> {
  const token = await getGhToken();
  return createOpenAICompatProvider(token, model, GITHUB_MODELS_BASE_URL);
}
