// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

const mockUseSession = vi.fn<
  () => {
    data: { user: { id: string } } | null;
    status: "authenticated" | "unauthenticated" | "loading";
  }
>(() => ({ data: { user: { id: "u1" } }, status: "authenticated" }));
vi.mock("@/shell/session", () => ({
  useSession: () => mockUseSession(),
}));

import {
  GlowProvider,
  useGlow,
  type GlowLevel,
} from "./glow-provider";
import { GLOW_STORAGE_KEY } from "@/lib/appearance";

// Probe component that surfaces the effective glow level for assertion.
function GlowProbe() {
  const { glowLevel } = useGlow();
  return <span data-testid="glow-level">{glowLevel}</span>;
}

const OriginalFetch = global.fetch;

beforeEach(() => {
  localStorage.clear();
  mockUseSession.mockReturnValue({ data: { user: { id: "u1" } }, status: "authenticated" });
  // The null-stored (new-device) branch fires a DB-seed fetch. Return a
  // not-ok/empty response so the seed is a no-op and the default stands.
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 404,
    json: async () => ({}),
  }) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  global.fetch = OriginalFetch;
  localStorage.clear();
});

describe("GlowProvider default level (D-01)", () => {
  it("defaults new devices (no stored value) to 'light'", async () => {
    render(
      <GlowProvider>
        <GlowProbe />
      </GlowProvider>,
    );

    // No DB seed lands (fetch not-ok), so the effective level stays the default.
    await waitFor(() => {
      expect(screen.getByTestId("glow-level").textContent).toBe("light");
    });
    expect(document.documentElement.dataset.glow).toBe("light");
  });

  it("preserves a stored preference (stored 'heavy' is NOT overridden by the 'light' default)", async () => {
    localStorage.setItem(GLOW_STORAGE_KEY, "heavy" satisfies GlowLevel);

    render(
      <GlowProvider>
        <GlowProbe />
      </GlowProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("glow-level").textContent).toBe("heavy");
    });
    expect(document.documentElement.dataset.glow).toBe("heavy");
    // A stored preference must never trigger the DB-seed fetch.
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("honors an explicit defaultLevel override when no value is stored", async () => {
    render(
      <GlowProvider defaultLevel="medium">
        <GlowProbe />
      </GlowProvider>,
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.glow).toBe("medium");
    });
    expect(screen.getByTestId("glow-level").textContent).toBe("medium");
  });

  it("seeds a new device with the level saved in the database", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ glowLevel: "heavy" }),
    }) as unknown as typeof fetch;

    render(
      <GlowProvider>
        <GlowProbe />
      </GlowProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("glow-level").textContent).toBe("heavy");
    });
    expect(document.documentElement.dataset.glow).toBe("heavy");
    expect(localStorage.getItem(GLOW_STORAGE_KEY)).toBe("heavy");
  });

  it("does not fetch /api/settings/sync when unauthenticated", async () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated" });

    render(
      <GlowProvider>
        <GlowProbe />
      </GlowProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("glow-level").textContent).toBe("light");
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
