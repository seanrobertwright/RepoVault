import Anthropic from "@anthropic-ai/sdk";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
  ToolDefinition,
  AIToolChunk,
  ToolExecutor,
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

    async *streamChatWithTools(
      messages: Message[],
      tools: ToolDefinition[],
      executeToolCall: ToolExecutor,
      options?: ChatOptions
    ): AsyncIterable<AIToolChunk> {
      const systemMessage = messages.find((m) => m.role === "system");
      const nonSystemMessages = messages.filter((m) => m.role !== "system");
      const maxRounds = 10;

      const anthropicTools = tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema,
      }));

      let currentMessages = nonSystemMessages.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

      for (let round = 0; round < maxRounds; round++) {
        const stream = client.messages.stream(
          {
            model: options?.model || model,
            max_tokens: options?.maxTokens || 4096,
            temperature: options?.temperature ?? 0.7,
            ...(systemMessage ? { system: systemMessage.content } : {}),
            messages: currentMessages,
            tools: anthropicTools as unknown as Parameters<typeof client.messages.stream>[0]["tools"],
          },
          { signal: options?.signal }
        );

        let hasToolUse = false;
        const contentBlocks: Array<{ type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string }> = [];

        for await (const event of stream) {
          if (event.type === "content_block_delta") {
            const delta = event.delta as unknown as Record<string, unknown>;
            if (delta.type === "text_delta" && typeof delta.text === "string") {
              yield { type: "text", content: delta.text };
            }
          } else if (event.type === "content_block_start") {
            const block = event.content_block as unknown as Record<string, unknown>;
            if (block.type === "tool_use") {
              hasToolUse = true;
            }
          }
        }

        const finalMessage = await stream.finalMessage();

        for (const block of finalMessage.content) {
          if (block.type === "text") {
            contentBlocks.push({ type: "text", text: block.text });
          } else if (block.type === "tool_use") {
            contentBlocks.push({
              type: "tool_use",
              id: block.id,
              name: block.name,
              input: block.input as Record<string, unknown>,
            });
          }
        }

        if (!hasToolUse) {
          yield {
            type: "done",
            content: "",
            usage: {
              inputTokens: finalMessage.usage.input_tokens,
              outputTokens: finalMessage.usage.output_tokens,
            },
          };
          return;
        }

        const toolResults: Array<{ type: "tool_result"; tool_use_id: string; content: string }> = [];

        for (const block of contentBlocks) {
          if (block.type === "tool_use" && block.id && block.name && block.input) {
            yield {
              type: "tool_call",
              content: "",
              toolCall: { id: block.id, name: block.name, input: block.input },
            };

            try {
              const result = await executeToolCall(block.name, block.input, options?.signal);
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: result,
              });
            } catch (err) {
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
              });
            }
          }
        }

        currentMessages = [
          ...currentMessages,
          { role: "assistant" as const, content: finalMessage.content as unknown as string },
          { role: "user" as const, content: toolResults as unknown as string },
        ];
      }

      yield { type: "error", content: "Max tool call rounds exceeded" };
    },
  };
}
