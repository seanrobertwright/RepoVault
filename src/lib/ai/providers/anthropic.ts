import Anthropic from "@anthropic-ai/sdk";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
} from "../types";

export function createAnthropicProvider(
  apiKey: string,
  model: string
): AIProvider {
  const client = new Anthropic({ apiKey });

  return {
    async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
      const systemMessage = messages.find((m) => m.role === "system");
      const nonSystemMessages = messages.filter((m) => m.role !== "system");

      const response = await client.messages.create(
        {
          model: options?.model ?? model,
          max_tokens: options?.maxTokens ?? 4096,
          temperature: options?.temperature ?? 0.7,
          ...(systemMessage ? { system: systemMessage.content } : {}),
          messages: nonSystemMessages.map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
          })),
        },
        { signal: options?.signal }
      );

      const content = response.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");

      return {
        content,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        model: response.model,
      };
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      const systemMessage = messages.find((m) => m.role === "system");
      const nonSystemMessages = messages.filter((m) => m.role !== "system");

      try {
        const stream = client.messages.stream(
          {
            model: options?.model ?? model,
            max_tokens: options?.maxTokens ?? 4096,
            temperature: options?.temperature ?? 0.7,
            ...(systemMessage ? { system: systemMessage.content } : {}),
            messages: nonSystemMessages.map((m) => ({
              role: m.role as "user" | "assistant",
              content: m.content,
            })),
          },
          { signal: options?.signal }
        );

        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            yield { type: "text", content: event.delta.text };
          }
        }

        const finalMessage = await stream.finalMessage();
        yield {
          type: "done",
          content: "",
          usage: {
            inputTokens: finalMessage.usage.input_tokens,
            outputTokens: finalMessage.usage.output_tokens,
          },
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
