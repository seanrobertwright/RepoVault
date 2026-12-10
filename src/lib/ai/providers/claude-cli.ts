import { execFile } from "child_process";
import { promisify } from "util";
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

const execFileAsync = promisify(execFile);

// Check if claude CLI is available and authenticated
export async function isClaudeCLIAvailable(): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("claude", ["-p", "--output-format", "json", "--no-session-persistence", "--bare", "ping"], {
      timeout: 10000,
      encoding: "utf-8",
    });
    const result = JSON.parse(stdout);
    // If is_error is true with "Not logged in", CLI is not authenticated
    return !result.is_error;
  } catch {
    return false;
  }
}

function buildPrompt(messages: Message[]): { systemPrompt: string | null; userPrompt: string } {
  const systemMessages = messages.filter((m) => m.role === "system");
  const nonSystemMessages = messages.filter((m) => m.role !== "system");

  const systemPrompt = systemMessages.length > 0
    ? systemMessages.map((m) => m.content).join("\n\n")
    : null;

  // Combine conversation into a single prompt for -p mode
  const userPrompt = nonSystemMessages
    .map((m) => {
      if (m.role === "assistant") return `Assistant: ${m.content}`;
      return m.content;
    })
    .join("\n\n");

  return { systemPrompt, userPrompt };
}

export function createClaudeCLIProvider(model: string): AIProvider {
  return {
    async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
      const { systemPrompt, userPrompt } = buildPrompt(messages);
      const useModel = options?.model ?? model;

      return startActiveObservation("claude-cli-chat", async (span) => {
        span.update({
          input: userPrompt.slice(0, 1000),
          metadata: { model: useModel, provider: "claude-cli" },
        });

        const args = [
          "-p",
          "--output-format", "json",
          "--no-session-persistence",
          "--model", useModel,
        ];

        if (systemPrompt) {
          args.push("--system-prompt", systemPrompt);
        }

        // Pass the prompt as the final argument
        args.push(userPrompt);

        try {
          const { stdout } = await execFileAsync("claude", args, {
            timeout: 120000, // 2 min timeout for AI responses
            encoding: "utf-8",
            maxBuffer: 10 * 1024 * 1024, // 10MB for large responses
            signal: options?.signal, // ends the program when the caller cancels
          });

          const result = JSON.parse(stdout);

          if (result.is_error) {
            throw new Error(result.result || "Claude CLI returned an error");
          }

          const response: AIResponse = {
            content: result.result || "",
            usage: {
              inputTokens: result.usage?.input_tokens ?? 0,
              outputTokens: result.usage?.output_tokens ?? 0,
            },
            model: useModel,
          };

          span.update({
            output: response.content.slice(0, 1000),
            metadata: {
              inputTokens: response.usage.inputTokens,
              outputTokens: response.usage.outputTokens,
            },
          });

          return response;
        } catch (error) {
          span.update({
            output: error instanceof Error ? error.message : "Unknown error",
          });
          if (error instanceof Error && error.message.includes("ETIMEDOUT")) {
            throw new Error("Claude CLI timed out. The request may be too large.");
          }
          throw error;
        }
      });
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      // claude -p doesn't support true streaming to our app,
      // so we run the full command and yield the result as a single chunk
      try {
        const response = await this.chat(messages, options);
        yield { type: "text", content: response.content };
        yield {
          type: "done",
          content: "",
          usage: response.usage,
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
      // Claude CLI doesn't support native tool use, so we simulate it:
      // 1. Inject tool descriptions into the system prompt
      // 2. Ask the model to output JSON tool calls in a known format
      // 3. Parse tool calls from the response, execute them, loop

      const maxRounds = 10;
      const toolDescriptions = tools
        .map(
          (t) =>
            `- ${t.name}: ${t.description}\n  Parameters: ${JSON.stringify(t.inputSchema)}`
        )
        .join("\n");

      const toolSystemSuffix = `\n\nYou have access to these tools:\n${toolDescriptions}\n\nTo call a tool, output a JSON block like this on its own line:\n<tool_call>{"name": "tool_name", "input": {"param": "value"}}</tool_call>\n\nYou may call multiple tools. After receiving tool results, continue your response. When you have enough information, respond normally without tool calls.`;

      // Inject tool instructions into messages
      const augmentedMessages = messages.map((m) => {
        if (m.role === "system") {
          return { ...m, content: m.content + toolSystemSuffix };
        }
        return m;
      });

      // If no system message, prepend one
      const hasSystem = augmentedMessages.some((m) => m.role === "system");
      const currentMessages: Message[] = hasSystem
        ? [...augmentedMessages]
        : [{ role: "system" as const, content: `You are a helpful assistant.${toolSystemSuffix}` }, ...augmentedMessages];

      for (let round = 0; round < maxRounds; round++) {
        try {
          const response = await this.chat(currentMessages, options);
          const text = response.content;

          // Parse tool calls from response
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

          // Yield the text content (without tool call blocks)
          const cleanText = text.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "").trim();
          if (cleanText) {
            yield { type: "text", content: cleanText };
          }

          // If no tool calls, we're done
          if (toolCalls.length === 0) {
            yield {
              type: "done",
              content: "",
              usage: response.usage,
            };
            return;
          }

          // Execute tool calls and collect results
          const toolResults: string[] = [];
          for (const tc of toolCalls) {
            yield {
              type: "tool_call",
              content: "",
              toolCall: { id: `cli-${Date.now()}`, name: tc.name, input: tc.input },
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

          // Add assistant response and tool results to conversation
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
