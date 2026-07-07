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

const AGENT_URL = process.env.PYTHON_AGENT_URL || "http://localhost:8008";

export async function isGeminiCLIAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${AGENT_URL}/api/auth/status/gemini`, {
      headers: { "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "" },
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    return data.authenticated === true;
  } catch {
    return false;
  }
}

/**
 * Proxy Gemini requests through the Python agent, which handles OAuth
 * credentials from `gemini login`. The Gemini CLI uses Google's Code Assist
 * API (cloudcode-pa.googleapis.com) with cloud-platform scoped OAuth — the
 * JS @google/genai SDK targets generativelanguage.googleapis.com which
 * rejects that scope.
 */
export function createGeminiCLIProvider(model: string): AIProvider {
  async function proxyChat(
    messages: Message[],
    options?: ChatOptions
  ): Promise<AIResponse> {
    const useModel = options?.model ?? model;

    const res = await fetch(`${AGENT_URL}/api/gemini/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "",
      },
      body: JSON.stringify({
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        model: useModel,
        maxTokens: options?.maxTokens ?? 4096,
        temperature: options?.temperature ?? 0.7,
      }),
      signal: options?.signal ?? AbortSignal.timeout(120000),
    });

    if (!res.ok) {
      const error = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(error.detail || error.error || `Gemini proxy error: ${res.status}`);
    }

    return await res.json();
  }

  return {
    async chat(
      messages: Message[],
      options?: ChatOptions
    ): Promise<AIResponse> {
      return proxyChat(messages, options);
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      // The proxy endpoint returns the full response; yield it as a single chunk
      try {
        const response = await proxyChat(messages, options);
        yield { type: "text", content: response.content };
        yield { type: "done", content: "", usage: response.usage };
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
        : [
            {
              role: "system" as const,
              content: `You are a helpful assistant.${toolSystemSuffix}`,
            },
            ...augmentedMessages,
          ];

      for (let round = 0; round < maxRounds; round++) {
        try {
          const response = await proxyChat(currentMessages, options);
          const text = response.content;

          const toolCallRegex = /<tool_call>([\s\S]*?)<\/tool_call>/g;
          let match;
          const toolCalls: Array<{
            name: string;
            input: Record<string, unknown>;
          }> = [];

          while ((match = toolCallRegex.exec(text)) !== null) {
            try {
              const parsed = JSON.parse(match[1].trim());
              if (parsed.name) {
                toolCalls.push({
                  name: parsed.name,
                  input: parsed.input || {},
                });
              }
            } catch {
              // Skip malformed tool calls
            }
          }

          const cleanText = text
            .replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "")
            .trim();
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
              toolCall: {
                id: `gemini-${Date.now()}`,
                name: tc.name,
                input: tc.input,
              },
            };

            try {
              const result = await executeToolCall(
                tc.name,
                tc.input,
                options?.signal
              );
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
