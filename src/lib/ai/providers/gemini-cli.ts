import type {
  AIProvider,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
} from "../types";
import { readFile, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const OAUTH_FILE = join(homedir(), ".gemini", "oauth_creds.json");
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GEMINI_CLIENT_ID =
  "681255809395-oo8ft2oprdrnp9e3aqf6av3hmdib135j.apps.googleusercontent.com";
const GEMINI_CLIENT_SECRET = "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";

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

async function refreshGeminiToken(
  auth: GeminiOAuth
): Promise<string | null> {
  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: GEMINI_CLIENT_ID,
        client_secret: GEMINI_CLIENT_SECRET,
        refresh_token: auth.refresh_token,
        grant_type: "refresh_token",
      }),
    });

    if (!res.ok) return null;

    const data = await res.json();
    if (data.access_token) {
      auth.access_token = data.access_token;
      auth.expiry_date = Date.now() + (data.expires_in || 3600) * 1000;
      if (data.id_token) auth.id_token = data.id_token;
      await writeFile(OAUTH_FILE, JSON.stringify(auth, null, 2), "utf-8");
      return data.access_token;
    }
    return null;
  } catch {
    return null;
  }
}

async function getGeminiAccessToken(): Promise<string | null> {
  const auth = await readGeminiAuth();
  if (!auth) return null;

  // Check if token is expired (with 1 min buffer)
  if (auth.expiry_date < Date.now() - 60000) {
    return refreshGeminiToken(auth);
  }

  return auth.access_token;
}

export async function isGeminiCLIAvailable(): Promise<boolean> {
  const auth = await readGeminiAuth();
  return !!auth?.access_token;
}

// Convert our Message format to Gemini API format
function toGeminiMessages(messages: Message[]) {
  const systemInstruction = messages.find((m) => m.role === "system");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  return { systemInstruction, contents };
}

export function createGeminiCLIProvider(model: string): AIProvider {
  return {
    async chat(
      messages: Message[],
      options?: ChatOptions
    ): Promise<AIResponse> {
      const token = await getGeminiAccessToken();
      if (!token) throw new Error("Gemini CLI not authenticated. Run `gemini` to login.");

      const useModel = options?.model ?? model;
      const { systemInstruction, contents } = toGeminiMessages(messages);

      const body: Record<string, unknown> = {
        contents,
        generationConfig: {
          maxOutputTokens: options?.maxTokens ?? 4096,
          temperature: options?.temperature ?? 0.7,
        },
      };

      if (systemInstruction) {
        body.systemInstruction = {
          parts: [{ text: systemInstruction.content }],
        };
      }

      const res = await fetch(
        `${GEMINI_API_BASE}/models/${useModel}:generateContent`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: options?.signal,
        }
      );

      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Gemini API error: ${res.status} ${err}`);
      }

      const data = await res.json();
      const candidate = data.candidates?.[0];
      const content =
        candidate?.content?.parts?.map((p: { text: string }) => p.text).join("") || "";

      return {
        content,
        usage: {
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        },
        model: useModel,
      };
    },

    async *streamChat(
      messages: Message[],
      options?: ChatOptions
    ): AsyncIterable<AIChunk> {
      const token = await getGeminiAccessToken();
      if (!token) {
        yield { type: "error", content: "Gemini CLI not authenticated" };
        return;
      }

      const useModel = options?.model ?? model;
      const { systemInstruction, contents } = toGeminiMessages(messages);

      const body: Record<string, unknown> = {
        contents,
        generationConfig: {
          maxOutputTokens: options?.maxTokens ?? 4096,
          temperature: options?.temperature ?? 0.7,
        },
      };

      if (systemInstruction) {
        body.systemInstruction = {
          parts: [{ text: systemInstruction.content }],
        };
      }

      try {
        const res = await fetch(
          `${GEMINI_API_BASE}/models/${useModel}:streamGenerateContent?alt=sse`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: options?.signal,
          }
        );

        if (!res.ok) {
          const err = await res.text();
          yield { type: "error", content: `Gemini API error: ${res.status} ${err}` };
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          yield { type: "error", content: "No response body" };
          return;
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let totalInput = 0;
        let totalOutput = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.slice(6));
                const text = data.candidates?.[0]?.content?.parts
                  ?.map((p: { text: string }) => p.text)
                  .join("");
                if (text) {
                  yield { type: "text", content: text };
                }
                if (data.usageMetadata) {
                  totalInput = data.usageMetadata.promptTokenCount ?? totalInput;
                  totalOutput = data.usageMetadata.candidatesTokenCount ?? totalOutput;
                }
              } catch {
                // skip unparseable SSE lines
              }
            }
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
  };
}
