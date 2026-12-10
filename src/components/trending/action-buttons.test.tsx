import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { inApp } from "@/__tests__/helpers/in-app";
import { ToastProvider } from "@/components/ui/toast";
import { TrendingActionButtons } from "./action-buttons";

const buttons = (props: Partial<React.ComponentProps<typeof TrendingActionButtons>>) => (
  <ToastProvider>
    <TrendingActionButtons
      fullName="octo/repo"
      initialStarCount={10}
      initialForkCount={3}
      initialStarred={false}
      initialForked={false}
      statusLoading={false}
      rateLimited={false}
      onRateLimitHit={() => {}}
      {...props}
    />
  </ToastProvider>
);

describe("TrendingActionButtons", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => Response.json({}));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the star and fork status only once it has loaded", () => {
    const { rerender } = render(buttons({ statusLoading: true }), { wrapper: inApp() });

    rerender(buttons({ statusLoading: true, initialStarred: true, initialForked: true }));
    expect(screen.getByRole("button", { name: "Star 10" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fork 3" })).toBeInTheDocument();

    rerender(buttons({ initialStarred: true, initialForked: true }));
    expect(screen.getByRole("button", { name: "Starred 10" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forked" })).toBeDisabled();
  });

  it("keeps a star the user just added until the status is loaded again", async () => {
    const { rerender } = render(buttons({}), { wrapper: inApp() });
    fireEvent.click(screen.getByRole("button", { name: "Star 10" }));
    await screen.findByText("Repository starred.");

    rerender(buttons({}));
    expect(screen.getByRole("button", { name: "Starred 11" })).toBeInTheDocument();

    rerender(buttons({ statusLoading: true }));
    rerender(buttons({ statusLoading: false }));
    expect(screen.getByRole("button", { name: "Star 10" })).toBeInTheDocument();
  });
});
