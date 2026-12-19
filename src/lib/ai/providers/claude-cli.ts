import { execFile } from "child_process";
import { promisify } from "util";
import { startActiveObservation } from "@langfuse/tracing";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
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

  };
}
