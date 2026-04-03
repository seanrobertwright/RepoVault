import OpenAI from "openai";
import { observeOpenAI } from "@langfuse/openai";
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

    async *streamChatWithTools(
      messages: Message[],
      tools: ToolDefinition[],
      executeToolCall: ToolExecutor,
      options?: ChatOptions
    ): AsyncIterable<AIToolChunk> {
      const maxRounds = 10;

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
