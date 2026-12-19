import OpenAI from "openai";
import { observeOpenAI } from "@langfuse/openai";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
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

  };
}
