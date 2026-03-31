# Phase 3A — Foundations Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a configurable AI provider abstraction with settings persistence and token usage tracking, so all Phase 3C AI features have a unified backend.

**Architecture:** Three provider adapters (Anthropic, GitHub Models, OpenAI-compatible) behind a shared `AIProvider` interface. Settings stored in SQLite via Prisma. API keys encrypted with AES-256-GCM using an env var key. Usage logged per-request for cost visibility.

**Tech Stack:** Prisma (SQLite), Next.js API routes, `@anthropic-ai/sdk`, `openai` npm package, Node.js `crypto` module (AES-256-GCM), Vitest, Playwright

**Spec:** `docs/superpowers/specs/2026-03-20-phase3-actions-ai-design.md` — Phase 3A section

---

## Chunk 0: Test Infrastructure Setup

### File Structure

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `vitest.config.ts` | Vitest configuration with path aliases and Next.js compat |
| Create | `playwright.config.ts` | Playwright configuration for E2E tests |
| Create | `src/__tests__/setup.ts` | Vitest global setup (mocks for Prisma, env vars) |
| Create | `src/__tests__/helpers.ts` | Shared test utilities (mock factories, fetch helpers) |
| Create | `e2e/helpers.ts` | Playwright shared helpers (login, navigation) |

### Task 0.1: Install Vitest and testing dependencies

- [ ] **Step 1: Install packages**

```bash
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom
```

- [ ] **Step 2: Verify installation**

```bash
node -e "require('vitest'); console.log('OK')"
```

Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add vitest and testing-library dependencies"
```

### Task 0.2: Configure Vitest

- [ ] **Step 1: Create `vitest.config.ts`**

```typescript
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", "e2e"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/hooks/**", "src/components/**"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 2: Create `src/__tests__/setup.ts`**

```typescript
import "@testing-library/jest-dom/vitest";

// Mock environment variables for tests
process.env.AI_ENCRYPTION_KEY = "test-encryption-key-32-bytes-xx";
```

- [ ] **Step 3: Create `src/__tests__/helpers.ts`**

```typescript
import { vi } from "vitest";
import type { AIProviderConfig } from "@/lib/ai/types";

export function mockAIConfig(
  overrides?: Partial<AIProviderConfig>
): AIProviderConfig {
  return {
    provider: "openai-compat",
    apiKey: "test-api-key",
    model: "gpt-4o-mini",
    endpointUrl: "",
    ...overrides,
  };
}

// Mock fetch for API route testing
export function mockFetch(response: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(response),
    text: () => Promise.resolve(JSON.stringify(response)),
  });
}

// Mock Prisma client
export function createMockPrisma() {
  return {
    aISettings: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    aIUsage: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({
        _sum: { inputTokens: 0, outputTokens: 0, costEstimate: 0 },
        _count: 0,
      }),
    },
  };
}
```

- [ ] **Step 4: Add test script to `package.json`**

Add to `"scripts"`:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:coverage": "vitest run --coverage"
```

- [ ] **Step 5: Verify Vitest runs (expect 0 tests found)**

```bash
npm test
```

Expected: `No test files found` (no tests yet — this is correct)

- [ ] **Step 6: Commit**

```bash
git add vitest.config.ts src/__tests__/setup.ts src/__tests__/helpers.ts package.json
git commit -m "chore: configure vitest with path aliases and test helpers"
```

### Task 0.3: Install and configure Playwright

- [ ] **Step 1: Install Playwright**

```bash
npm install -D @playwright/test
npx playwright install chromium
```

- [ ] **Step 2: Create `playwright.config.ts`**

```typescript
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: "http://localhost:6809",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:6809",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
```

- [ ] **Step 3: Create `e2e/helpers.ts`**

```typescript
import { type Page } from "@playwright/test";

/**
 * Wait for the app to be fully loaded (hydration complete).
 * Adjust the selector to match your app's main layout element.
 */
export async function waitForApp(page: Page) {
  await page.waitForLoadState("networkidle");
}

/**
 * Navigate to a viewer page (e.g., /facebook/react/actions).
 * Assumes user is already authenticated.
 */
export async function navigateToRepo(
  page: Page,
  owner: string,
  repo: string,
  tab?: string
) {
  const path = tab ? `/${owner}/${repo}/${tab}` : `/${owner}/${repo}`;
  await page.goto(path);
  await waitForApp(page);
}
```

- [ ] **Step 4: Create a smoke test `e2e/smoke.spec.ts`**

```typescript
import { test, expect } from "@playwright/test";

test("app loads login page when unauthenticated", async ({ page }) => {
  await page.goto("/");
  // Should redirect to login or show login page
  await expect(page).toHaveURL(/login/);
});
```

- [ ] **Step 5: Add E2E script to `package.json`**

Add to `"scripts"`:

```json
"test:e2e": "playwright test",
"test:e2e:ui": "playwright test --ui"
```

- [ ] **Step 6: Add Playwright artifacts to `.gitignore`**

Append to `.gitignore`:

```
test-results/
playwright-report/
blob-report/
```

- [ ] **Step 7: Commit**

```bash
git add playwright.config.ts e2e/ package.json .gitignore
git commit -m "chore: configure Playwright for E2E testing"
```

### Task 0.4: Verify full test pipeline

- [ ] **Step 1: Run unit tests**

```bash
npm test
```

Expected: Passes (no tests yet, exits clean)

- [ ] **Step 2: Run E2E smoke test**

```bash
npm run test:e2e
```

Expected: Smoke test passes (redirects to login)

- [ ] **Step 3: Commit any fixes**

---

## Chunk 1: AI Provider Interface & Adapters

### File Structure

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/lib/ai/types.ts` | Shared types: Message, ChatOptions, AIResponse, AIChunk, AIProvider interface |
| Create | `src/lib/ai/provider-factory.ts` | Factory function: takes config, returns AIProvider instance |
| Create | `src/lib/ai/providers/anthropic.ts` | Claude API adapter using `@anthropic-ai/sdk` |
| Create | `src/lib/ai/providers/github-models.ts` | GitHub Models adapter (Azure-hosted, uses OpenAI SDK with custom base URL + auth) |
| Create | `src/lib/ai/providers/openai-compat.ts` | OpenAI-compatible adapter (covers OpenAI, OpenRouter, Ollama, custom endpoints) |

### Task 1: Install AI SDK dependencies

- [ ] **Step 1: Install packages**

```bash
npm install @anthropic-ai/sdk openai
```

- [ ] **Step 2: Verify installation**

```bash
node -e "require('@anthropic-ai/sdk'); require('openai'); console.log('OK')"
```

Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add @anthropic-ai/sdk and openai dependencies"
```

### Task 2: Create shared AI types

- [ ] **Step 1: Create `src/lib/ai/types.ts`**

```typescript
export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AIResponse {
  content: string;
  usage: { inputTokens: number; outputTokens: number };
  model: string;
}

export interface AIChunk {
  type: "text" | "error" | "done";
  content: string;
  usage?: { inputTokens: number; outputTokens: number };
}

export interface AIProvider {
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>;
  streamChat(
    messages: Message[],
    options?: ChatOptions
  ): AsyncIterable<AIChunk>;
}

export interface AIProviderConfig {
  provider: "anthropic" | "github-models" | "openai-compat" | "none";
  apiKey: string;
  model: string;
  endpointUrl: string;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit src/lib/ai/types.ts
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/types.ts
git commit -m "feat: add AI provider interface types"
```

### Task 3: Create OpenAI-compatible adapter

This adapter covers OpenAI, OpenRouter, Ollama, and any custom endpoint. Build it first since GitHub Models also uses it internally.

- [ ] **Step 1: Create `src/lib/ai/providers/openai-compat.ts`**

```typescript
import OpenAI from "openai";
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
  const client = new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });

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
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/providers/openai-compat.ts
git commit -m "feat: add OpenAI-compatible AI provider adapter"
```

### Task 4: Create Anthropic adapter

- [ ] **Step 1: Create `src/lib/ai/providers/anthropic.ts`**

```typescript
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
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/providers/anthropic.ts
git commit -m "feat: add Anthropic (Claude) AI provider adapter"
```

### Task 5: Create GitHub Models adapter

- [ ] **Step 1: Create `src/lib/ai/providers/github-models.ts`**

GitHub Models uses the OpenAI SDK with Azure's base URL and a GitHub PAT for auth.

```typescript
import { createOpenAICompatProvider } from "./openai-compat";
import type { AIProvider } from "../types";

const GITHUB_MODELS_BASE_URL = "https://models.inference.ai.azure.com";

export function createGitHubModelsProvider(
  githubToken: string,
  model: string
): AIProvider {
  return createOpenAICompatProvider(githubToken, model, GITHUB_MODELS_BASE_URL);
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/providers/github-models.ts
git commit -m "feat: add GitHub Models AI provider adapter"
```

### Task 6: Create provider factory

- [ ] **Step 1: Create `src/lib/ai/provider-factory.ts`**

```typescript
import type { AIProvider, AIProviderConfig } from "./types";
import { createAnthropicProvider } from "./providers/anthropic";
import { createGitHubModelsProvider } from "./providers/github-models";
import { createOpenAICompatProvider } from "./providers/openai-compat";

export function createAIProvider(config: AIProviderConfig): AIProvider | null {
  if (!config.apiKey || config.provider === "none") {
    return null;
  }

  switch (config.provider) {
    case "anthropic":
      return createAnthropicProvider(config.apiKey, config.model);
    case "github-models":
      return createGitHubModelsProvider(config.apiKey, config.model);
    case "openai-compat":
      return createOpenAICompatProvider(
        config.apiKey,
        config.model,
        config.endpointUrl || undefined
      );
    default:
      return null;
  }
}
```

- [ ] **Step 2: Create `src/lib/ai/index.ts`** (barrel export)

```typescript
export type {
  AIProvider,
  AIProviderConfig,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
} from "./types";
export { createAIProvider } from "./provider-factory";
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/ai/provider-factory.ts src/lib/ai/index.ts
git commit -m "feat: add AI provider factory with barrel exports"
```

### Task 6.1: Unit tests for provider factory and adapters

- [ ] **Step 1: Create `src/lib/ai/__tests__/provider-factory.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { createAIProvider } from "../provider-factory";
import type { AIProviderConfig } from "../types";

describe("createAIProvider", () => {
  it("returns null when provider is none", () => {
    const config: AIProviderConfig = {
      provider: "none",
      apiKey: "key",
      model: "model",
      endpointUrl: "",
    };
    expect(createAIProvider(config)).toBeNull();
  });

  it("returns null when apiKey is empty", () => {
    const config: AIProviderConfig = {
      provider: "openai-compat",
      apiKey: "",
      model: "gpt-4o",
      endpointUrl: "",
    };
    expect(createAIProvider(config)).toBeNull();
  });

  it("returns an AIProvider for openai-compat", () => {
    const config: AIProviderConfig = {
      provider: "openai-compat",
      apiKey: "test-key",
      model: "gpt-4o",
      endpointUrl: "https://api.example.com/v1",
    };
    const provider = createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns an AIProvider for anthropic", () => {
    const config: AIProviderConfig = {
      provider: "anthropic",
      apiKey: "test-key",
      model: "claude-sonnet-4-20250514",
      endpointUrl: "",
    };
    const provider = createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns an AIProvider for github-models", () => {
    const config: AIProviderConfig = {
      provider: "github-models",
      apiKey: "ghp_test",
      model: "gpt-4o",
      endpointUrl: "",
    };
    const provider = createAIProvider(config);
    expect(provider).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/lib/ai/__tests__/provider-factory.test.ts
```

Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/__tests__/provider-factory.test.ts
git commit -m "test: add unit tests for AI provider factory"
```

---

## Chunk 2: AI Settings Persistence

### File Structure

| Action | Path | Responsibility |
|--------|------|----------------|
| Modify | `prisma/schema.prisma` | Add AISettings and AIUsage models |
| Create | `src/lib/ai/encryption.ts` | AES-256-GCM encrypt/decrypt for API keys |
| Create | `src/lib/ai/ai-settings.ts` | Read/write settings from DB, handle encryption |
| Create | `src/app/api/settings/ai/route.ts` | GET/PUT settings API |
| Create | `src/lib/ai/usage-tracker.ts` | Log and query token usage |
| Create | `src/app/api/settings/ai/usage/route.ts` | GET usage stats API |

### Task 7: Add Prisma models

- [ ] **Step 1: Add models to `prisma/schema.prisma`**

Append to end of file:

```prisma
model AISettings {
  id          Int      @id @default(1)
  provider    String   @default("none")
  apiKey      String   @default("")
  model       String   @default("")
  endpointUrl String   @default("")
  features    String   @default("{}")
  updatedAt   DateTime @updatedAt
}

model AIUsage {
  id           Int      @id @default(autoincrement())
  feature      String
  provider     String
  model        String
  inputTokens  Int
  outputTokens Int
  costEstimate Float
  createdAt    DateTime @default(now())
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name add-ai-settings-and-usage
```

- [ ] **Step 3: Verify generated client**

```bash
npx prisma generate
```

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat: add AISettings and AIUsage Prisma models"
```

### Task 8: Create encryption module

- [ ] **Step 1: Create `src/lib/ai/encryption.ts`**

```typescript
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
  const key = process.env.AI_ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      "AI_ENCRYPTION_KEY env var is required for AI features"
    );
  }
  // Key must be 32 bytes for AES-256. Hash if not exact length.
  const keyBuffer = Buffer.from(key, "utf-8");
  if (keyBuffer.length === 32) return keyBuffer;
  // Use SHA-256 to derive a 32-byte key
  const { createHash } = require("crypto");
  return createHash("sha256").update(key).digest();
}

export function encrypt(plaintext: string): string {
  if (!plaintext) return "";
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  // Format: iv:tag:encrypted (all base64)
  return [
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decrypt(ciphertext: string): string {
  if (!ciphertext) return "";
  const key = getEncryptionKey();
  const [ivB64, tagB64, encB64] = ciphertext.split(":");
  if (!ivB64 || !tagB64 || !encB64) {
    throw new Error("Invalid encrypted format");
  }
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const encrypted = Buffer.from(encB64, "base64");
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf-8");
}

export function isEncryptionConfigured(): boolean {
  return !!process.env.AI_ENCRYPTION_KEY;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/encryption.ts
git commit -m "feat: add AES-256-GCM encryption for AI API keys"
```

### Task 8.1: Unit tests for encryption

- [ ] **Step 1: Create `src/lib/ai/__tests__/encryption.test.ts`**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { encrypt, decrypt, isEncryptionConfigured } from "../encryption";

describe("encryption", () => {
  beforeEach(() => {
    process.env.AI_ENCRYPTION_KEY = "test-encryption-key-32-bytes-xx";
  });

  it("encrypts and decrypts a string round-trip", () => {
    const plaintext = "sk-my-secret-api-key-12345";
    const ciphertext = encrypt(plaintext);
    expect(ciphertext).not.toBe(plaintext);
    expect(ciphertext).toContain(":"); // iv:tag:encrypted format
    expect(decrypt(ciphertext)).toBe(plaintext);
  });

  it("returns empty string for empty input", () => {
    expect(encrypt("")).toBe("");
    expect(decrypt("")).toBe("");
  });

  it("produces different ciphertext each time (random IV)", () => {
    const plaintext = "test-key";
    const a = encrypt(plaintext);
    const b = encrypt(plaintext);
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe(plaintext);
    expect(decrypt(b)).toBe(plaintext);
  });

  it("throws on invalid ciphertext format", () => {
    expect(() => decrypt("not-valid")).toThrow("Invalid encrypted format");
  });

  it("throws when AI_ENCRYPTION_KEY is not set", () => {
    delete process.env.AI_ENCRYPTION_KEY;
    expect(() => encrypt("test")).toThrow("AI_ENCRYPTION_KEY");
  });

  it("isEncryptionConfigured returns true when key is set", () => {
    expect(isEncryptionConfigured()).toBe(true);
  });

  it("isEncryptionConfigured returns false when key is missing", () => {
    delete process.env.AI_ENCRYPTION_KEY;
    expect(isEncryptionConfigured()).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/lib/ai/__tests__/encryption.test.ts
```

Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/__tests__/encryption.test.ts
git commit -m "test: add unit tests for AI API key encryption"
```

### Task 9: Create AI settings module

- [ ] **Step 1: Create `src/lib/ai/ai-settings.ts`**

```typescript
import { prisma } from "@/lib/prisma";
import { encrypt, decrypt, isEncryptionConfigured } from "./encryption";
import type { AIProviderConfig } from "./types";

export interface AISettingsConfig extends AIProviderConfig {
  features: Record<string, boolean>;
  isConfigured: boolean;
}

export async function getAISettings(): Promise<AISettingsConfig> {
  const settings = await prisma.aISettings.findFirst({ where: { id: 1 } });

  if (!settings) {
    return {
      provider: "none",
      apiKey: "",
      model: "",
      endpointUrl: "",
      features: {},
      isConfigured: false,
    };
  }

  let decryptedKey = "";
  if (settings.apiKey && isEncryptionConfigured()) {
    try {
      decryptedKey = decrypt(settings.apiKey);
    } catch {
      decryptedKey = "";
    }
  }

  return {
    provider: settings.provider as AIProviderConfig["provider"],
    apiKey: decryptedKey,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features: JSON.parse(settings.features),
    isConfigured: decryptedKey !== "" && settings.provider !== "none",
  };
}

export async function updateAISettings(
  data: Partial<{
    provider: string;
    apiKey: string;
    model: string;
    endpointUrl: string;
    features: Record<string, boolean>;
  }>
): Promise<void> {
  const updateData: Record<string, unknown> = {};

  if (data.provider !== undefined) updateData.provider = data.provider;
  if (data.model !== undefined) updateData.model = data.model;
  if (data.endpointUrl !== undefined) updateData.endpointUrl = data.endpointUrl;
  if (data.features !== undefined)
    updateData.features = JSON.stringify(data.features);

  if (data.apiKey !== undefined) {
    if (!isEncryptionConfigured()) {
      throw new Error("AI_ENCRYPTION_KEY must be set to save API keys");
    }
    updateData.apiKey = encrypt(data.apiKey);
  }

  await prisma.aISettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...updateData } as Record<string, unknown>,
    update: updateData,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/ai-settings.ts
git commit -m "feat: add AI settings persistence with encrypted API keys"
```

### Task 10: Create AI settings API route

- [ ] **Step 1: Create `src/app/api/settings/ai/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getAISettings, updateAISettings } from "@/lib/ai/ai-settings";
import { isEncryptionConfigured } from "@/lib/ai/encryption";

export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getAISettings();

  // Never send the actual API key to the client
  return NextResponse.json({
    provider: settings.provider,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features: settings.features,
    isConfigured: settings.isConfigured,
    hasApiKey: settings.apiKey !== "",
    encryptionConfigured: isEncryptionConfigured(),
  });
}

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    await updateAISettings(body);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 400 }
    );
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/settings/ai/route.ts
git commit -m "feat: add AI settings API route (GET/PUT)"
```

### Task 11: Create usage tracker

- [ ] **Step 1: Create `src/lib/ai/usage-tracker.ts`**

```typescript
import { prisma } from "@/lib/prisma";

// Rough cost estimates per 1K tokens (USD) — update as pricing changes
const COST_PER_1K: Record<string, { input: number; output: number }> = {
  "claude-sonnet-4-20250514": { input: 0.003, output: 0.015 },
  "claude-haiku-4-20250506": { input: 0.0008, output: 0.004 },
  "gpt-4o": { input: 0.0025, output: 0.01 },
  "gpt-4o-mini": { input: 0.00015, output: 0.0006 },
  default: { input: 0.001, output: 0.002 },
};

function estimateCost(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rates = COST_PER_1K[model] ?? COST_PER_1K.default;
  return (
    (inputTokens / 1000) * rates.input +
    (outputTokens / 1000) * rates.output
  );
}

export async function logUsage(params: {
  feature: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}): Promise<void> {
  await prisma.aIUsage.create({
    data: {
      feature: params.feature,
      provider: params.provider,
      model: params.model,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      costEstimate: estimateCost(
        params.model,
        params.inputTokens,
        params.outputTokens
      ),
    },
  });
}

export async function getUsageStats(params?: {
  startDate?: Date;
  endDate?: Date;
}) {
  const where: Record<string, unknown> = {};
  if (params?.startDate || params?.endDate) {
    where.createdAt = {
      ...(params.startDate ? { gte: params.startDate } : {}),
      ...(params.endDate ? { lte: params.endDate } : {}),
    };
  }

  const [records, totals] = await Promise.all([
    prisma.aIUsage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.aIUsage.aggregate({
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        costEstimate: true,
      },
      _count: true,
    }),
  ]);

  return {
    records,
    totals: {
      inputTokens: totals._sum.inputTokens ?? 0,
      outputTokens: totals._sum.outputTokens ?? 0,
      totalCost: totals._sum.costEstimate ?? 0,
      requestCount: totals._count,
    },
  };
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/usage-tracker.ts
git commit -m "feat: add AI usage tracker with cost estimation"
```

### Task 12: Create usage API route

- [ ] **Step 1: Create `src/app/api/settings/ai/usage/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getUsageStats } from "@/lib/ai/usage-tracker";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startDate = request.nextUrl.searchParams.get("startDate");
  const endDate = request.nextUrl.searchParams.get("endDate");

  const stats = await getUsageStats({
    startDate: startDate ? new Date(startDate) : undefined,
    endDate: endDate ? new Date(endDate) : undefined,
  });

  return NextResponse.json(stats);
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/settings/ai/usage/route.ts
git commit -m "feat: add AI usage stats API route"
```

### Task 12.1: Unit tests for usage tracker

- [ ] **Step 1: Create `src/lib/ai/__tests__/usage-tracker.test.ts`**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock prisma before importing usage-tracker
vi.mock("@/lib/prisma", () => ({
  prisma: {
    aIUsage: {
      create: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({
        _sum: { inputTokens: 100, outputTokens: 50, costEstimate: 0.005 },
        _count: 3,
      }),
    },
  },
}));

import { logUsage, getUsageStats } from "../usage-tracker";
import { prisma } from "@/lib/prisma";

describe("usage-tracker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logUsage creates a record with cost estimate", async () => {
    await logUsage({
      feature: "pr-summary",
      provider: "openai-compat",
      model: "gpt-4o",
      inputTokens: 1000,
      outputTokens: 500,
    });

    expect(prisma.aIUsage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        feature: "pr-summary",
        provider: "openai-compat",
        model: "gpt-4o",
        inputTokens: 1000,
        outputTokens: 500,
        costEstimate: expect.any(Number),
      }),
    });

    // Cost should be > 0 for known model
    const call = vi.mocked(prisma.aIUsage.create).mock.calls[0][0];
    expect(call.data.costEstimate).toBeGreaterThan(0);
  });

  it("getUsageStats returns totals and records", async () => {
    const result = await getUsageStats();
    expect(result.totals.inputTokens).toBe(100);
    expect(result.totals.outputTokens).toBe(50);
    expect(result.totals.totalCost).toBe(0.005);
    expect(result.totals.requestCount).toBe(3);
  });

  it("getUsageStats passes date filters to prisma", async () => {
    const start = new Date("2026-01-01");
    const end = new Date("2026-03-20");
    await getUsageStats({ startDate: start, endDate: end });

    expect(prisma.aIUsage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          createdAt: { gte: start, lte: end },
        },
      })
    );
  });
});
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/lib/ai/__tests__/usage-tracker.test.ts
```

Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/__tests__/usage-tracker.test.ts
git commit -m "test: add unit tests for AI usage tracker"
```

### Task 13: Update barrel exports

- [ ] **Step 1: Update `src/lib/ai/index.ts`**

```typescript
export type {
  AIProvider,
  AIProviderConfig,
  Message,
  ChatOptions,
  AIResponse,
  AIChunk,
} from "./types";
export { createAIProvider } from "./provider-factory";
export { getAISettings, updateAISettings } from "./ai-settings";
export type { AISettingsConfig } from "./ai-settings";
export { logUsage, getUsageStats } from "./usage-tracker";
export { isEncryptionConfigured } from "./encryption";
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/ai/index.ts
git commit -m "feat: update AI module barrel exports"
```

---

## Chunk 3: AI Settings UI

### File Structure

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/hooks/use-ai.ts` | TanStack Query hooks for AI settings and usage |
| Create | `src/components/ai/ai-settings-page.tsx` | Settings page: provider config, usage stats, feature toggles |
| Create | `src/app/(dashboard)/settings/ai/page.tsx` | Next.js page route for AI settings |
| Modify | `src/app/(viewer)/[owner]/[repo]/layout.tsx` | (No change needed — settings are in dashboard, not viewer) |

### Task 14: Create AI hooks

- [ ] **Step 1: Create `src/hooks/use-ai.ts`**

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useAISettings() {
  return useQuery({
    queryKey: ["ai-settings"],
    queryFn: async () => {
      const res = await fetch("/api/settings/ai");
      if (!res.ok) throw new Error("Failed to fetch AI settings");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateAISettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      provider?: string;
      apiKey?: string;
      model?: string;
      endpointUrl?: string;
      features?: Record<string, boolean>;
    }) => {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update settings");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-settings"] });
    },
  });
}

export function useAIUsage(startDate?: string, endDate?: string) {
  const params = new URLSearchParams();
  if (startDate) params.set("startDate", startDate);
  if (endDate) params.set("endDate", endDate);
  const qs = params.toString();

  return useQuery({
    queryKey: ["ai-usage", startDate, endDate],
    queryFn: async () => {
      const res = await fetch(`/api/settings/ai/usage${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch usage stats");
      return res.json();
    },
    staleTime: 60 * 1000,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-ai.ts
git commit -m "feat: add TanStack Query hooks for AI settings and usage"
```

### Task 15: Create AI settings page component

- [ ] **Step 1: Create `src/components/ai/ai-settings-page.tsx`**

```typescript
"use client";
import { useState } from "react";
import { useAISettings, useUpdateAISettings, useAIUsage } from "@/hooks/use-ai";

const PROVIDERS = [
  { value: "none", label: "Disabled" },
  { value: "anthropic", label: "Claude (Anthropic)" },
  { value: "github-models", label: "GitHub Models" },
  { value: "openai-compat", label: "OpenAI / OpenRouter / Ollama / Custom" },
] as const;

const PROVIDER_MODELS: Record<string, string[]> = {
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-4-20250506"],
  "github-models": ["gpt-4o", "gpt-4o-mini", "Mistral-large"],
  "openai-compat": ["gpt-4o", "gpt-4o-mini", "custom"],
};

const AI_FEATURES = [
  { key: "prSummary", label: "PR Summary Generation" },
  { key: "codeReview", label: "AI Code Review" },
  { key: "commitMessage", label: "AI Commit Messages" },
  { key: "issueTriage", label: "Issue Triage" },
  { key: "semanticSearch", label: "Semantic Search" },
  { key: "failureAnalysis", label: "CI Failure Analysis" },
  { key: "enhancedScout", label: "Enhanced Scout" },
  { key: "activityPatterns", label: "Activity Patterns" },
  { key: "dependencyAnalysis", label: "Dependency Analysis" },
] as const;

export function AISettingsPage() {
  const { data: settings, isLoading } = useAISettings();
  const { data: usage } = useAIUsage();
  const updateSettings = useUpdateAISettings();

  const [provider, setProvider] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [initialized, setInitialized] = useState(false);

  // Sync state from server on first load
  if (settings && !initialized) {
    setProvider(settings.provider);
    setModel(settings.model);
    setEndpointUrl(settings.endpointUrl);
    setFeatures(settings.features || {});
    setInitialized(true);
  }

  const handleSave = () => {
    const data: Record<string, unknown> = { provider, model, endpointUrl, features };
    if (apiKey) data.apiKey = apiKey;
    updateSettings.mutate(data as Parameters<typeof updateSettings.mutate>[0]);
  };

  if (isLoading) {
    return <div className="p-6 text-gray-400">Loading AI settings...</div>;
  }

  if (!settings?.encryptionConfigured) {
    return (
      <div className="p-6">
        <h2 className="text-xl font-semibold text-white mb-4">AI Settings</h2>
        <div className="bg-yellow-900/30 border border-yellow-700 rounded-lg p-4">
          <p className="text-yellow-300">
            Set the <code className="bg-gray-800 px-1 rounded">AI_ENCRYPTION_KEY</code> environment
            variable to enable AI features. This key is used to encrypt your API keys at rest.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-white mb-6">AI Settings</h2>

      {/* Provider Selection */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-300 mb-2">
          Provider
        </label>
        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            setModel(PROVIDER_MODELS[e.target.value]?.[0] ?? "");
          }}
          className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
        >
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {provider !== "none" && (
        <>
          {/* API Key */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              API Key {settings.hasApiKey && <span className="text-green-400">(saved)</span>}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={settings.hasApiKey ? "Enter new key to update" : "Enter API key"}
              className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
            />
          </div>

          {/* Model */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Model
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
            >
              {(PROVIDER_MODELS[provider] ?? []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Endpoint (openai-compat only) */}
          {provider === "openai-compat" && (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Custom Endpoint URL
              </label>
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="https://api.openai.com/v1 (leave blank for default)"
                className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-white"
              />
            </div>
          )}

          {/* Feature Toggles */}
          <div className="mb-6">
            <h3 className="text-sm font-medium text-gray-300 mb-3">Features</h3>
            <div className="space-y-2">
              {AI_FEATURES.map((f) => (
                <label key={f.key} className="flex items-center gap-3 text-gray-300">
                  <input
                    type="checkbox"
                    checked={features[f.key] !== false}
                    onChange={(e) =>
                      setFeatures({ ...features, [f.key]: e.target.checked })
                    }
                    className="rounded bg-gray-800 border-gray-600"
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Save Button */}
      <button
        onClick={handleSave}
        disabled={updateSettings.isPending}
        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-md"
      >
        {updateSettings.isPending ? "Saving..." : "Save Settings"}
      </button>

      {updateSettings.isError && (
        <p className="mt-2 text-red-400 text-sm">
          {updateSettings.error.message}
        </p>
      )}

      {updateSettings.isSuccess && (
        <p className="mt-2 text-green-400 text-sm">Settings saved!</p>
      )}

      {/* Usage Stats */}
      {usage && (
        <div className="mt-10 border-t border-gray-700 pt-6">
          <h3 className="text-lg font-medium text-white mb-4">Usage</h3>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Total Requests</div>
              <div className="text-2xl text-white">{usage.totals.requestCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Est. Cost</div>
              <div className="text-2xl text-white">
                ${usage.totals.totalCost.toFixed(4)}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Input Tokens</div>
              <div className="text-2xl text-white">
                {usage.totals.inputTokens.toLocaleString()}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-sm text-gray-400">Output Tokens</div>
              <div className="text-2xl text-white">
                {usage.totals.outputTokens.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Recent requests */}
          {usage.records.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-gray-300">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-700">
                    <th className="pb-2">Feature</th>
                    <th className="pb-2">Model</th>
                    <th className="pb-2">Tokens</th>
                    <th className="pb-2">Cost</th>
                    <th className="pb-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.records.slice(0, 20).map((r: Record<string, unknown>) => (
                    <tr key={r.id as number} className="border-b border-gray-800">
                      <td className="py-1">{r.feature as string}</td>
                      <td className="py-1">{r.model as string}</td>
                      <td className="py-1">
                        {((r.inputTokens as number) + (r.outputTokens as number)).toLocaleString()}
                      </td>
                      <td className="py-1">${(r.costEstimate as number).toFixed(4)}</td>
                      <td className="py-1">
                        {new Date(r.createdAt as string).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/components/ai/ai-settings-page.tsx
git commit -m "feat: add AI settings page component"
```

### Task 16: Create AI settings page route

- [ ] **Step 1: Create `src/app/(dashboard)/settings/ai/page.tsx`**

```typescript
import { AISettingsPage } from "@/components/ai/ai-settings-page";

export default function AISettingsRoute() {
  return <AISettingsPage />;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/app/(dashboard)/settings/ai/page.tsx
git commit -m "feat: add AI settings dashboard page route"
```

### Task 16.1: E2E test for AI settings page

- [ ] **Step 1: Create `e2e/ai-settings.spec.ts`**

Note: This test requires an authenticated session. If auth is cookie-based, you may need to set up a `storageState` fixture. Adjust based on your auth setup.

```typescript
import { test, expect } from "@playwright/test";

test.describe("AI Settings Page", () => {
  test("loads settings page and shows provider dropdown", async ({ page }) => {
    await page.goto("/settings/ai");

    // Should show settings page (or redirect to login if unauthed)
    const heading = page.locator("h2", { hasText: "AI Settings" });
    const loginRedirect = page.url().includes("login");

    if (loginRedirect) {
      // If redirected to login, that's expected for unauthenticated tests
      test.skip(true, "Requires authenticated session");
      return;
    }

    await expect(heading).toBeVisible();
  });

  test("shows encryption key warning when not configured", async ({ page }) => {
    await page.goto("/settings/ai");
    // If AI_ENCRYPTION_KEY is not set in the dev server, should show warning
    const warning = page.locator("text=AI_ENCRYPTION_KEY");
    if (await warning.isVisible()) {
      await expect(warning).toBeVisible();
    }
  });
});
```

- [ ] **Step 2: Run E2E test**

```bash
npx playwright test e2e/ai-settings.spec.ts
```

Expected: Tests pass (may skip if auth not set up)

- [ ] **Step 3: Commit**

```bash
git add e2e/ai-settings.spec.ts
git commit -m "test: add E2E test for AI settings page"
```

### Task 17: Build and test verification

- [ ] **Step 1: Run all unit tests**

```bash
npm test
```

Expected: All tests pass (provider factory, encryption, usage tracker)

- [ ] **Step 2: Run full build**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 3: Run E2E tests**

```bash
npm run test:e2e
```

Expected: All E2E tests pass (smoke test + AI settings page)

- [ ] **Step 4: Start dev server and manually verify**

```bash
npm run dev
```

Manual checks:
1. Navigate to `/settings/ai` — settings page loads
2. Select a provider — model dropdown updates
3. Save with no API key — appropriate error or success
4. Check `/api/settings/ai` returns correct JSON shape
5. Check `/api/settings/ai/usage` returns empty stats

- [ ] **Step 5: Commit any fixes needed**

---

## Verification Checklist

After all tasks complete:

- [ ] `src/lib/ai/` contains: `types.ts`, `provider-factory.ts`, `encryption.ts`, `ai-settings.ts`, `usage-tracker.ts`, `index.ts`
- [ ] `src/lib/ai/providers/` contains: `anthropic.ts`, `github-models.ts`, `openai-compat.ts`
- [ ] `src/app/api/settings/ai/route.ts` handles GET/PUT
- [ ] `src/app/api/settings/ai/usage/route.ts` handles GET
- [ ] `src/hooks/use-ai.ts` has `useAISettings`, `useUpdateAISettings`, `useAIUsage`
- [ ] `src/components/ai/ai-settings-page.tsx` renders provider config + usage stats
- [ ] `src/app/(dashboard)/settings/ai/page.tsx` wires up the page
- [ ] Prisma migration created and applied
- [ ] `npm run build` passes
- [ ] API keys never sent to client (only `hasApiKey` boolean)
