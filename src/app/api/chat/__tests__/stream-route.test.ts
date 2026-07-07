// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mock auth — returns a valid session by default
vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({
    user: { id: "user-1" },
    accessToken: "gho_fake_token",
    expires: "2099-01-01",
  }),
  getGitHubAccessToken: vi.fn().mockResolvedValue("gho_fake_token"),
}));

// Mock prisma
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chatSession: {
      findFirst: vi.fn().mockResolvedValue({ id: "session-1", userId: "user-1" }),
      update: vi.fn(),
    },
    chatMessage: {
      create: vi.fn().mockResolvedValue({ id: "msg-1" }),
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

// Mock AI settings — default to "none" (the most common failure)
const mockGetAISettings = vi.fn();
vi.mock("@/lib/ai/ai-settings", () => ({
  getAISettings: (...args: unknown[]) => mockGetAISettings(...args),
}));

// Mock provider factory
const mockCreateAIProvider = vi.fn();
vi.mock("@/lib/ai/provider-factory", () => ({
  createAIProvider: (...args: unknown[]) => mockCreateAIProvider(...args),
}));

// Mock scout dependencies (not under test)
vi.mock("@/lib/scout-ai/context", () => ({
  buildUserContext: vi.fn().mockResolvedValue({ userContext: {} }),
}));
vi.mock("@/lib/scout-ai/system-prompt", () => ({
  buildScoutSystemPrompt: vi.fn().mockReturnValue("system prompt"),
}));
vi.mock("@/lib/scout-ai/agent", () => ({
  SCOUT_TOOLS: [],
  createToolExecutor: vi.fn().mockReturnValue(vi.fn()),
}));
vi.mock("@/lib/ai/usage-tracker", () => ({
  logUsage: vi.fn(),
}));

// Import the route handler under test
import { POST } from "../[sessionId]/messages/stream/route";

function makeRequest(content: string): NextRequest {
  return new NextRequest("http://localhost:6809/api/chat/session-1/messages/stream", {
    method: "POST",
    body: JSON.stringify({ content }),
    headers: { "Content-Type": "application/json" },
  });
}

const routeContext = { params: Promise.resolve({ sessionId: "session-1" }) };

describe("stream route fail-fast error paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 501 when provider is 'none'", async () => {
    mockGetAISettings.mockResolvedValue({
      provider: "none",
      apiKey: "",
      model: "",
      endpointUrl: "",
      features: {},
      isConfigured: false,
    });

    const response = await POST(makeRequest("hello"), routeContext);

    expect(response.status).toBe(501);
    const body = await response.json();
    expect(body.error).toMatch(/no ai provider configured/i);
  });

  it("returns 502 when provider fails to initialize", async () => {
    mockGetAISettings.mockResolvedValue({
      provider: "openai-compat",
      apiKey: "test-key",
      model: "gpt-4o",
      endpointUrl: "",
      features: {},
      isConfigured: true,
    });
    mockCreateAIProvider.mockResolvedValue(null);

    const response = await POST(makeRequest("hello"), routeContext);

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error).toMatch(/failed to initialize/i);
    expect(body.error).toContain("openai-compat");
  });

  it("returns 501 when provider lacks streamChatWithTools", async () => {
    mockGetAISettings.mockResolvedValue({
      provider: "openai-compat",
      apiKey: "test-key",
      model: "gpt-4o",
      endpointUrl: "",
      features: {},
      isConfigured: true,
    });
    // Provider exists but has no streamChatWithTools
    mockCreateAIProvider.mockResolvedValue({
      chat: vi.fn(),
      streamChat: vi.fn(),
      // streamChatWithTools intentionally omitted
    });

    const response = await POST(makeRequest("hello"), routeContext);

    expect(response.status).toBe(501);
    const body = await response.json();
    expect(body.error).toMatch(/does not support tool-use streaming/i);
  });

  it("returns 401 when not authenticated", async () => {
    const { auth } = await import("@/lib/auth");
    (auth as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

    const response = await POST(makeRequest("hello"), routeContext);

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 400 when content is empty", async () => {
    const response = await POST(makeRequest("   "), routeContext);

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/content required/i);
  });
});
