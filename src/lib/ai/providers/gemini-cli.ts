import { GoogleGenAI } from "@google/genai";
import { startActiveObservation } from "@langfuse/tracing";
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

export function createGeminiCLIProvider(model: string): AIProvider {
  return {
    async chat(
      messages: Message[],
      options?: ChatOptions
    ): Promise<AIResponse> {
      const token = await getGeminiAccessToken();
      if (!token) throw new Error("Gemini CLI not authenticated. Run `gemini` to login.");

      const useModel = options?.model ?? model;

      return startActiveObservation("gemini-cli-chat", async (span) => {
        const lastUserMsg = messages.filter((m) => m.role === "user").pop();
        span.update({
          input: lastUserMsg?.content?.slice(0, 1000),
          metadata: { model: useModel, provider: "gemini-cli" },
        });

        // Use @google/genai SDK with OAuth token
        const ai = new GoogleGenAI({
          vertexai: false,
          googleAuthOptions: {
            credentials: {
              type: "authorized_user",
              client_id: GEMINI_CLIENT_ID,
              client_secret: GEMINI_CLIENT_SECRET,
              refresh_token: (await readGeminiAuth())?.refresh_token || "",
            },
          },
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
      const token = await getGeminiAccessToken();
      if (!token) {
        yield { type: "error", content: "Gemini CLI not authenticated" };
        return;
      }

      const useModel = options?.model ?? model;

      const ai = new GoogleGenAI({
        vertexai: false,
        googleAuthOptions: {
          credentials: {
            type: "authorized_user",
            client_id: GEMINI_CLIENT_ID,
            client_secret: GEMINI_CLIENT_SECRET,
            refresh_token: (await readGeminiAuth())?.refresh_token || "",
          },
        },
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
  };
}
