export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AIResponse {
  content: string;
  usage: { inputTokens: number; outputTokens: number };
  model: string;
}

export interface AIChunk {
  type: "text" | "error" | "done";
  content: string;
  usage?: { inputTokens: number; outputTokens: number };
}

export interface AIProvider {
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>;
  streamChat(
    messages: Message[],
    options?: ChatOptions
  ): AsyncIterable<AIChunk>;
}

export type AIProviderType =
  | "anthropic"
  | "github-copilot"
  | "openai-compat"
  | "openrouter"
  | "local"
  | "codex-cli"
  | "gemini-cli"
  | "claude-cli"
  | "none";

export interface AIProviderConfig {
  provider: AIProviderType;
  apiKey: string;
  model: string;
  endpointUrl: string;
}
