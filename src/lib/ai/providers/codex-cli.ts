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
import { readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const AUTH_FILE = join(homedir(), ".codex", "auth.json");

interface CodexAuth {
  OPENAI_API_KEY: string | null;
}

async function readCodexAuth(): Promise<CodexAuth | null> {
  try {
    const content = await readFile(AUTH_FILE, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Resolve a real OpenAI API key for codex.
 * Checks: env var → auth file OPENAI_API_KEY field. Never a subscription token.
 */
async function getCodexApiKey(): Promise<string | null> {
  // Treat an empty string the same as absent (WR-01) so both this resolver and
  // isCodexCLIAvailable() agree on what "present" means. Nullish coalescing
  // would have let OPENAI_API_KEY="" (common in Docker env blocks) mask a valid
  // key in ~/.codex/auth.json and then fail at first request.
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey) return envKey;
  return (await readCodexAuth())?.OPENAI_API_KEY || null;
}

export async function isCodexCLIAvailable(): Promise<boolean> {
  if (process.env.OPENAI_API_KEY) return true;
  return !!(await readCodexAuth())?.OPENAI_API_KEY;
}

/**
 * Create a Codex provider backed by a real OpenAI API key.
 * Returns a provider only when a real OPENAI_API_KEY is resolvable (env or auth file).
 */
export async function createCodexCLIProvider(
  model: string
): Promise<AIProvider | null> {
  // Verify a real API key exists (env var or auth.json OPENAI_API_KEY field)
  const available = await isCodexCLIAvailable();
  if (!available) return null;

  function createClient(token: string) {
    return observeOpenAI(
      new OpenAI({ apiKey: token, baseURL: "https://api.openai.com/v1" })
    );
  }

  async function getFreshClient() {
    const token = await getCodexApiKey();
    if (!token)
      throw new Error(
        "Codex requires a real OPENAI_API_KEY (env var or ~/.codex/auth.json). ChatGPT subscription tokens are not supported for API access."
      );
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

      // WR-04: accumulate usage across ALL rounds — including tool-call rounds,
      // whose token spend was previously dropped and thus under-reported against
      // the daily cap. The terminal `done` chunk carries the cumulative total.
      let totalInputTokens = 0;
      let totalOutputTokens = 0;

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
        // Capture this round's usage as it arrives; fold it into the running
        // totals once the round's stream is fully drained. Capturing (rather
        // than yielding done mid-stream) also fixes the latent ordering bug
        // where a usage chunk arriving before the tool_calls delta would
        // prematurely terminate the tool loop.
        let roundInputTokens = 0;
        let roundOutputTokens = 0;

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

          if (chunk.usage) {
            roundInputTokens = chunk.usage.prompt_tokens ?? 0;
            roundOutputTokens = chunk.usage.completion_tokens ?? 0;
          }
        }

        // Fold this round's usage into the cumulative total regardless of
        // whether the round issued tool calls.
        totalInputTokens += roundInputTokens;
        totalOutputTokens += roundOutputTokens;

        if (!hasToolCalls) {
          yield {
            type: "done",
            content: "",
            usage: {
              inputTokens: totalInputTokens,
              outputTokens: totalOutputTokens,
            },
          };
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
