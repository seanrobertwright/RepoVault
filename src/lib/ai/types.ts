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

// Tool definitions for AI providers
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>; // JSON Schema
}

// Chunks emitted during tool-use streaming
export interface AIToolChunk {
  type: "text" | "tool_call" | "tool_result" | "error" | "done";
  content: string;
  toolCall?: {
    id: string;
    name: string;
    input: Record<string, unknown>;
  };
  usage?: { inputTokens: number; outputTokens: number };
}

// Function that executes a tool and returns a result string
export type ToolExecutor = (
  name: string,
  input: Record<string, unknown>,
  signal?: AbortSignal
) => Promise<string>;

export interface AIProvider {
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>;
  streamChat(
    messages: Message[],
    options?: ChatOptions
  ): AsyncIterable<AIChunk>;
  streamChatWithTools?(
    messages: Message[],
    tools: ToolDefinition[],
    executeToolCall: ToolExecutor,
    options?: ChatOptions
  ): AsyncIterable<AIToolChunk>;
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
