import { GoogleGenAI } from "@google/genai";
import { startActiveObservation } from "@langfuse/tracing";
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

const OAUTH_FILE = join(homedir(), ".gemini", "oauth_creds.json");
const GEMINI_CLIENT_ID =
  "REDACTED_CLIENT_ID";
const GEMINI_CLIENT_SECRET = "REDACTED_CLIENT_SECRET";
const GEMINI_OAUTH_SCOPE = "https://www.googleapis.com/auth/cloud-platform";

interface GeminiOAuth {
  access_token: string;
  scope: string;
  token_type: string;
  id_token: string;
  expiry_date: number;
  refresh_token: string;
}

async function readGeminiAuth(): Promise<GeminiOAuth | null> {
  try {
    const content = await readFile(OAUTH_FILE, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Create a GoogleGenAI client using either:
 * 1. GOOGLE_GENERATIVE_AI_API_KEY env var (simplest, works in Docker)
 * 2. OAuth credentials from ~/.gemini/oauth_creds.json (Gemini CLI login)
 */
async function createGeminiClient(): Promise<GoogleGenAI> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (apiKey) {
    return new GoogleGenAI({ apiKey });
  }

  const auth = await readGeminiAuth();
  if (auth?.refresh_token) {
    return new GoogleGenAI({
      vertexai: false,
      googleAuthOptions: {
        credentials: {
          type: "authorized_user",
          client_id: GEMINI_CLIENT_ID,
          client_secret: GEMINI_CLIENT_SECRET,
          refresh_token: auth.refresh_token,
        },
        scopes: [GEMINI_OAUTH_SCOPE],
      },
    });
  }

  throw new Error(
    "Gemini not authenticated. Set GOOGLE_GENERATIVE_AI_API_KEY or run `gemini` to login."
  );
}

export async function isGeminiCLIAvailable(): Promise<boolean> {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) return true;
  const auth = await readGeminiAuth();
  return !!auth?.refresh_token;
}

export function createGeminiCLIProvider(model: string): AIProvider {
  return {
    async chat(
      messages: Message[],
      options?: ChatOptions
    ): Promise<AIResponse> {
      const ai = await createGeminiClient();
      const useModel = options?.model ?? model;

      return startActiveObservation("gemini-cli-chat", async (span) => {
        const lastUserMsg = messages.filter((m) => m.role === "user").pop();
        span.update({
          input: lastUserMsg?.content?.slice(0, 1000),
          metadata: { model: useModel, provider: "gemini-cli" },
        });

        const systemMessage = messages.find((m) => m.role === "system");
        const nonSystemMessages = messages.filter((m) => m.role !== "system");

        const contents = nonSystemMessages.map((m) => ({
          role: m.role === "assistant" ? ("model" as const) : ("user" as const),
          parts: [{ text: m.content }],
        }));

        const config: Record<string, unknown> = {
          maxOutputTokens: options?.maxTokens ?? 4096,
          temperature: options?.temperature ?? 0.7,
        };

        if (systemMessage) {
          config.systemInstruction = systemMessage.content;
        }

        const response = await ai.models.generateContent({
          model: useModel,
          contents,
          config,
        });

        const content = response.text || "";
        const aiResponse: AIResponse = {
          content,
          usage: {
            inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
            outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
          },
          model: useModel,
        };

        span.update({
          output: content.slice(0, 1000),
          metadata: {
            inputTokens: aiResponse.usage.inputTokens,
            outputTokens: aiResponse.usage.outputTokens,
          },
        });

        return aiResponse;
      });
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      let ai: GoogleGenAI;
      try {
        ai = await createGeminiClient();
      } catch (error) {
        yield { type: "error", content: error instanceof Error ? error.message : "Gemini not authenticated" };
        return;
      }

      const useModel = options?.model ?? model;

      const systemMessage = messages.find((m) => m.role === "system");
      const nonSystemMessages = messages.filter((m) => m.role !== "system");

      const contents = nonSystemMessages.map((m) => ({
        role: m.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: m.content }],
      }));

      const config: Record<string, unknown> = {
        maxOutputTokens: options?.maxTokens ?? 4096,
        temperature: options?.temperature ?? 0.7,
      };

      if (systemMessage) {
        config.systemInstruction = systemMessage.content;
      }

      try {
        const response = await ai.models.generateContentStream({
          model: useModel,
          contents,
          config,
        });

        let totalInput = 0;
        let totalOutput = 0;

        for await (const chunk of response) {
          const text = chunk.text;
          if (text) {
            yield { type: "text", content: text };
          }
          if (chunk.usageMetadata) {
            totalInput = chunk.usageMetadata.promptTokenCount ?? totalInput;
            totalOutput = chunk.usageMetadata.candidatesTokenCount ?? totalOutput;
          }
        }

        yield {
          type: "done",
          content: "",
          usage: { inputTokens: totalInput, outputTokens: totalOutput },
        };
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
      const toolDescriptions = tools
        .map(
          (t) =>
            `- ${t.name}: ${t.description}\n  Parameters: ${JSON.stringify(t.inputSchema)}`
        )
        .join("\n");

      const toolSystemSuffix = `\n\nYou have access to these tools:\n${toolDescriptions}\n\nTo call a tool, output a JSON block like this on its own line:\n<tool_call>{"name": "tool_name", "input": {"param": "value"}}</tool_call>\n\nYou may call multiple tools. After receiving tool results, continue your response. When you have enough information, respond normally without tool calls.`;

      const augmentedMessages = messages.map((m) => {
        if (m.role === "system") {
          return { ...m, content: m.content + toolSystemSuffix };
        }
        return m;
      });

      const hasSystem = augmentedMessages.some((m) => m.role === "system");
      const currentMessages: Message[] = hasSystem
        ? [...augmentedMessages]
        : [{ role: "system" as const, content: `You are a helpful assistant.${toolSystemSuffix}` }, ...augmentedMessages];

      for (let round = 0; round < maxRounds; round++) {
        try {
          const response = await this.chat(currentMessages, options);
          const text = response.content;

          const toolCallRegex = /<tool_call>([\s\S]*?)<\/tool_call>/g;
          let match;
          const toolCalls: Array<{ name: string; input: Record<string, unknown> }> = [];

          while ((match = toolCallRegex.exec(text)) !== null) {
            try {
              const parsed = JSON.parse(match[1].trim());
              if (parsed.name) {
                toolCalls.push({ name: parsed.name, input: parsed.input || {} });
              }
            } catch {
              // Skip malformed tool calls
            }
          }

          const cleanText = text.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "").trim();
          if (cleanText) {
            yield { type: "text", content: cleanText };
          }

          if (toolCalls.length === 0) {
            yield { type: "done", content: "", usage: response.usage };
            return;
          }

          const toolResults: string[] = [];
          for (const tc of toolCalls) {
            yield {
              type: "tool_call",
              content: "",
              toolCall: { id: `gemini-${Date.now()}`, name: tc.name, input: tc.input },
            };

            try {
              const result = await executeToolCall(tc.name, tc.input, options?.signal);
              toolResults.push(`Tool "${tc.name}" result: ${result}`);
            } catch (err) {
              toolResults.push(
                `Tool "${tc.name}" error: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          }

          currentMessages.push({ role: "assistant", content: text });
          currentMessages.push({
            role: "user",
            content: `Tool results:\n${toolResults.join("\n\n")}`,
          });
        } catch (error) {
          yield {
            type: "error",
            content: error instanceof Error ? error.message : "Unknown error",
          };
          return;
        }
      }

      yield { type: "error", content: "Max tool call rounds exceeded" };
    },
  };
}
