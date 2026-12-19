import OpenAI from "openai";
import { observeOpenAI } from "@langfuse/openai";
import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
} from "../types";

export function createOpenAICompatProvider(
  apiKey: string,
  model: string,
  baseURL?: string
): AIProvider {
  const client = observeOpenAI(
    new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) })
  );

  return {
    async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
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
        const stream = await client.chat.completions.create(
          {
            model: options?.model ?? model,
            messages: messages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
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
