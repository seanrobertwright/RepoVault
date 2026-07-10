// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GraphToolbar } from "./GraphToolbar";

afterEach(() => cleanup());

describe("GraphToolbar", () => {
  it("calls onRefresh when Refresh is clicked (idle)", () => {
    const onRefresh = vi.fn();
    render(
      <GraphToolbar
        onRefresh={onRefresh}
        isSyncing={false}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("spins the RefreshCw icon and disables Refresh while syncing", () => {
    render(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={true}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    const refreshBtn = screen.getByRole("button", { name: /refresh/i });
    expect(refreshBtn).toBeDisabled();
    expect(refreshBtn).toHaveAttribute("aria-busy", "true");
    expect(refreshBtn.querySelector("svg")).toHaveClass("animate-spin");
  });

  it("reflects showRewritten via aria-pressed and toggles on click", () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={false}
        showRewritten={false}
        onToggleRewritten={onToggle}
      />
    );
    const toggle = screen.getByRole("button", { name: /show rewritten history/i });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={false}
        showRewritten={true}
        onToggleRewritten={onToggle}
      />
    );
    expect(
      screen.getByRole("button", { name: /show rewritten history/i })
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("renders the Syncing… pill only while syncing", () => {
    const { rerender } = render(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={false}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    expect(screen.queryByText(/syncing/i)).toBeNull();

    rerender(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={true}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    expect(screen.getByText(/syncing/i)).toBeInTheDocument();
  });
});
