import { createOpenAICompatProvider } from "./openai-compat";
import type { AIProvider } from "../types";
import { readFile, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const AUTH_FILE = join(homedir(), ".codex", "auth.json");
const OPENAI_TOKEN_URL = "https://oauth2.openai.com/token";

interface CodexAuth {
  OPENAI_API_KEY: string | null;
  tokens?: {
    id_token: string;
    access_token: string;
    refresh_token: string;
    account_id: string;
  };
  last_refresh?: string;
}

async function readCodexAuth(): Promise<CodexAuth | null> {
  try {
    const content = await readFile(AUTH_FILE, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function refreshCodexToken(auth: CodexAuth): Promise<string | null> {
  if (!auth.tokens?.refresh_token) return null;

  try {
    const res = await fetch(OPENAI_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: auth.tokens.refresh_token,
        client_id: "app_EMoamEEZ73f0CkXaXp7hrann",
      }),
    });

    if (!res.ok) return null;

    const data = await res.json();
    if (data.access_token) {
      // Update the stored tokens
      auth.tokens.access_token = data.access_token;
      if (data.refresh_token) auth.tokens.refresh_token = data.refresh_token;
      if (data.id_token) auth.tokens.id_token = data.id_token;
      auth.last_refresh = new Date().toISOString();
      await writeFile(AUTH_FILE, JSON.stringify(auth, null, 2), "utf-8");
      return data.access_token;
    }
    return null;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64").toString()
    );
    return payload.exp * 1000 < Date.now() - 60000; // 1 min buffer
  } catch {
    return true;
  }
}

async function getCodexAccessToken(): Promise<string | null> {
  const auth = await readCodexAuth();
  if (!auth) return null;

  // If API key is set, use that directly
  if (auth.OPENAI_API_KEY) return auth.OPENAI_API_KEY;

  if (!auth.tokens?.access_token) return null;

  // Check if token needs refresh
  if (isTokenExpired(auth.tokens.access_token)) {
    return refreshCodexToken(auth);
  }

  return auth.tokens.access_token;
}

export async function isCodexCLIAvailable(): Promise<boolean> {
  const auth = await readCodexAuth();
  return !!(auth?.tokens?.access_token || auth?.OPENAI_API_KEY);
}

export async function createCodexCLIProvider(
  model: string
): Promise<AIProvider | null> {
  const token = await getCodexAccessToken();
  if (!token) return null;

  return createOpenAICompatProvider(token, model, "https://api.openai.com/v1");
}
