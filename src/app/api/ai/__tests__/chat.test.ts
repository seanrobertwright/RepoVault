// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user-1" } }),
}));

vi.mock("@/lib/ai/ai-settings", () => ({
  getAISettings: vi.fn().mockResolvedValue({
    provider: "openai-compat",
    apiKey: "test-key",
    model: "gpt-4o-mini",
    endpointUrl: "",
    features: {},
    isConfigured: true,
  }),
}));

vi.mock("@/lib/ai/provider-factory", () => ({
  createAIProvider: vi.fn().mockReturnValue({
    chat: vi.fn().mockResolvedValue({
      content: "AI response",
      model: "gpt-4o-mini",
      usage: { inputTokens: 100, outputTokens: 50 },
    }),
  }),
}));

vi.mock("@/lib/ai/usage-tracker", () => ({
  logUsage: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from "../chat/route";
import { logUsage } from "@/lib/ai/usage-tracker";
import { NextRequest } from "next/server";

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/ai/chat", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("returns AI response and logs usage", async () => {
    const req = makeRequest({
      feature: "pr-summary",
      messages: [{ role: "user", content: "Summarize this PR" }],
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.content).toBe("AI response");
    expect(logUsage).toHaveBeenCalledWith(expect.objectContaining({
      feature: "pr-summary",
      inputTokens: 100,
      outputTokens: 50,
    }));
  });

  it("rejects when feature and messages missing", async () => {
    const req = makeRequest({});
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
