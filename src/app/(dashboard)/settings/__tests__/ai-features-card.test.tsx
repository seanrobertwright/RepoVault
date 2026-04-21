// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { AIFeaturesCard } from "../ai-features-card";

beforeEach(() => {
  // Default: /api/ai/spend returns idle usage
  global.fetch = vi.fn().mockImplementation(async (url: string) => {
    if (String(url).includes("/api/ai/spend")) {
      return {
        ok: true,
        json: async () => ({ spendCents: 0, capCents: 500, resumesAt: new Date().toISOString() }),
      } as Response;
    }
    return { ok: true, json: async () => ({}) } as Response;
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AIFeaturesCard", () => {
  it("renders initial values: checkbox unchecked, input shows 5.00", () => {
    render(
      <AIFeaturesCard initialSettings={{ enableAiExplanations: false, aiDailyCapCents: 500 }} />
    );
    const checkbox = screen.getByRole("checkbox", { name: /enable ai explanations/i });
    expect((checkbox as HTMLInputElement).checked).toBe(false);
    const input = screen.getByLabelText(/daily spend cap/i) as HTMLInputElement;
    expect(input.value).toBe("5.00");
  });

  it("toggles checkbox when clicked", () => {
    render(
      <AIFeaturesCard initialSettings={{ enableAiExplanations: false, aiDailyCapCents: 500 }} />
    );
    const checkbox = screen.getByRole("checkbox", { name: /enable ai explanations/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
  });

  it("saves with cents payload and shows 'Saved' on success", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/api/ai/spend")) {
        return {
          ok: true,
          json: async () => ({ spendCents: 0, capCents: 500, resumesAt: "" }),
        } as Response;
      }
      // POST to settings endpoint
      expect(init?.method).toBe("PUT");
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({ enableAiExplanations: true, aiDailyCapCents: 1000 });
      return { ok: true, json: async () => ({}) } as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <AIFeaturesCard initialSettings={{ enableAiExplanations: false, aiDailyCapCents: 500 }} />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /enable ai explanations/i }));
    const input = screen.getByLabelText(/daily spend cap/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "10.00" } });

    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(screen.getByText(/saved/i)).toBeInTheDocument());
  });

  it("shows error message when save fails", async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("/api/ai/spend")) {
        return { ok: true, json: async () => ({ spendCents: 0, capCents: 500, resumesAt: "" }) } as Response;
      }
      return { ok: false, json: async () => ({ error: "boom" }) } as Response;
    }) as unknown as typeof fetch;

    render(
      <AIFeaturesCard initialSettings={{ enableAiExplanations: false, aiDailyCapCents: 500 }} />
    );
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(screen.getByText(/error/i)).toBeInTheDocument());
  });
});
