import OpenAI from "openai";
import { observeOpenAI } from "@langfuse/openai";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
  AIToolChunk,
  ToolDefinition,
  ToolExecutor,
} from "../types";
import { readFile, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const AUTH_FILE = join(homedir(), ".codex", "auth.json");
const OPENAI_TOKEN_URL = "https://oauth2.openai.com/token";

interface CodexAuth {
  OPENAI_API_KEY: string | null;
  tokens?: {
    id_token: string;
    access_token: string;
    refresh_token: string;
    account_id: string;
  };
  last_refresh?: string;
}

async function readCodexAuth(): Promise<CodexAuth | null> {
  try {
    const content = await readFile(AUTH_FILE, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function refreshCodexToken(auth: CodexAuth): Promise<string | null> {
  if (!auth.tokens?.refresh_token) return null;

  try {
    const res = await fetch(OPENAI_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: auth.tokens.refresh_token,
        client_id: "app_EMoamEEZ73f0CkXaXp7hrann",
      }),
    });

    if (!res.ok) return null;

    const data = await res.json();
    if (data.access_token) {
      // Update the stored tokens
      auth.tokens.access_token = data.access_token;
      if (data.refresh_token) auth.tokens.refresh_token = data.refresh_token;
      if (data.id_token) auth.tokens.id_token = data.id_token;
      auth.last_refresh = new Date().toISOString();
      try {
        await writeFile(AUTH_FILE, JSON.stringify(auth, null, 2), "utf-8");
      } catch {
        // Volume might be read-only from app container; token is still valid in memory
      }
      return data.access_token;
    }
    return null;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64").toString()
    );
    return payload.exp * 1000 < Date.now() - 60000; // 1 min buffer
  } catch {
    return true;
  }
}

/**
 * Get a valid access token, refreshing if needed.
 * Checks: env var → auth file API key → OAuth tokens (with refresh).
 */
async function getCodexAccessToken(): Promise<string | null> {
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey) return envKey;

  const auth = await readCodexAuth();
  if (!auth) return null;

  if (auth.OPENAI_API_KEY) return auth.OPENAI_API_KEY;

  if (!auth.tokens?.access_token) return null;

  if (isTokenExpired(auth.tokens.access_token)) {
    return refreshCodexToken(auth);
  }

  return auth.tokens.access_token;
}

export async function isCodexCLIAvailable(): Promise<boolean> {
  if (process.env.OPENAI_API_KEY) return true;
  const auth = await readCodexAuth();
  return !!(auth?.tokens?.access_token || auth?.OPENAI_API_KEY);
}

/**
 * Create a Codex CLI provider that refreshes the OAuth token on every request.
 * Returns a provider as long as credentials exist (env var, API key, or OAuth tokens).
 */
export async function createCodexCLIProvider(
  model: string
): Promise<AIProvider | null> {
  // Verify credentials exist (but don't require a valid access token yet)
  const available = await isCodexCLIAvailable();
  if (!available) return null;

  function createClient(token: string) {
    return observeOpenAI(
      new OpenAI({ apiKey: token, baseURL: "https://api.openai.com/v1" })
    );
  }

  async function getFreshClient() {
    const token = await getCodexAccessToken();
    if (!token) throw new Error("Codex CLI not authenticated. Run 'codex login' or set OPENAI_API_KEY.");
    return createClient(token);
  }

  return {
    async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
      const client = await getFreshClient();
      const response = await client.chat.completions.create(
        {
          model: options?.model ?? model,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          max_tokens: options?.maxTokens ?? 4096,
          temperature: options?.temperature ?? 0.7,
        },
        { signal: options?.signal }
      );

      return {
        content: response.choices[0]?.message?.content ?? "",
        usage: {
          inputTokens: response.usage?.prompt_tokens ?? 0,
          outputTokens: response.usage?.completion_tokens ?? 0,
        },
        model: response.model,
      };
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      try {
        const client = await getFreshClient();
        const stream = await client.chat.completions.create(
          {
            model: options?.model ?? model,
            messages: messages.map((m) => ({ role: m.role, content: m.content })),
            max_tokens: options?.maxTokens ?? 4096,
            temperature: options?.temperature ?? 0.7,
            stream: true,
            stream_options: { include_usage: true },
          },
          { signal: options?.signal }
        );

        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            yield { type: "text", content: delta };
          }
          if (chunk.usage) {
            yield {
              type: "done",
              content: "",
              usage: {
                inputTokens: chunk.usage.prompt_tokens ?? 0,
                outputTokens: chunk.usage.completion_tokens ?? 0,
              },
            };
          }
        }
      } catch (error) {
        yield {
          type: "error",
          content: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },

    async *streamChatWithTools(
      messages: Message[],
      tools: ToolDefinition[],
      executeToolCall: ToolExecutor,
      options?: ChatOptions
    ): AsyncIterable<AIToolChunk> {
      const maxRounds = 10;
      const client = await getFreshClient();

      const openaiTools = tools.map((t) => ({
        type: "function" as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      }));

      const currentMessages = messages.map((m) => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      }));

      for (let round = 0; round < maxRounds; round++) {
        const stream = await client.chat.completions.create(
          {
            model: options?.model || model,
            max_tokens: options?.maxTokens || 4096,
            temperature: options?.temperature ?? 0.7,
            messages: currentMessages,
            tools: openaiTools,
            stream: true,
            stream_options: { include_usage: true },
          },
          { signal: options?.signal }
        );

        const toolCalls: Map<number, { id: string; name: string; arguments: string }> = new Map();
        let hasToolCalls = false;
        let assistantContent = "";

        for await (const chunk of stream) {
          const delta = chunk.choices?.[0]?.delta;

          if (delta?.content) {
            assistantContent += delta.content;
            yield { type: "text", content: delta.content };
          }

          if (delta?.tool_calls) {
            hasToolCalls = true;
            for (const tc of delta.tool_calls) {
              const existing = toolCalls.get(tc.index) || { id: "", name: "", arguments: "" };
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.name = tc.function.name;
              if (tc.function?.arguments) existing.arguments += tc.function.arguments;
              toolCalls.set(tc.index, existing);
            }
          }

          if (chunk.usage && !hasToolCalls) {
            yield {
              type: "done",
              content: "",
              usage: {
                inputTokens: chunk.usage.prompt_tokens,
                outputTokens: chunk.usage.completion_tokens,
              },
            };
            return;
          }
        }

        if (!hasToolCalls) {
          yield { type: "done", content: "", usage: undefined };
          return;
        }

        const toolCallsArray = [...toolCalls.values()];
        const toolResults: Array<{ role: "tool"; tool_call_id: string; content: string }> = [];

        for (const tc of toolCallsArray) {
          let input: Record<string, unknown> = {};
          try {
            input = JSON.parse(tc.arguments);
          } catch {
            input = { raw: tc.arguments };
          }

          yield {
            type: "tool_call",
            content: "",
            toolCall: { id: tc.id, name: tc.name, input },
          };

          try {
            const result = await executeToolCall(tc.name, input, options?.signal);
            toolResults.push({ role: "tool", tool_call_id: tc.id, content: result });
          } catch (err) {
            toolResults.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
            });
          }
        }

        currentMessages.push({
          role: "assistant",
          content: assistantContent,
          tool_calls: toolCallsArray.map((tc) => ({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: tc.arguments },
          })),
        } as unknown as typeof currentMessages[number]);

        for (const result of toolResults) {
          currentMessages.push(result as unknown as typeof currentMessages[number]);
        }
      }

      yield { type: "error", content: "Max tool call rounds exceeded" };
    },
  };
}
