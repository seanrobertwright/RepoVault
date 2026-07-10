// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { GraphToolbar } from "./GraphToolbar";

afterEach(() => cleanup());

// Plan 24-09: GraphToolbar now renders ThemeSwitcher, whose useTheme() THROWS
// without a ThemeProvider. Wrap every render/rerender in the provider.
function renderToolbar(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe("GraphToolbar", () => {
  it("calls onRefresh when Refresh is clicked (idle)", () => {
    const onRefresh = vi.fn();
    renderToolbar(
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
    renderToolbar(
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
    const { rerender } = renderToolbar(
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
      <ThemeProvider>
        <GraphToolbar
          onRefresh={() => {}}
          isSyncing={false}
          showRewritten={true}
          onToggleRewritten={onToggle}
        />
      </ThemeProvider>
    );
    expect(
      screen.getByRole("button", { name: /show rewritten history/i })
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("renders the Syncing… pill only while syncing", () => {
    const { rerender } = renderToolbar(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={false}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    expect(screen.queryByText(/syncing/i)).toBeNull();

    rerender(
      <ThemeProvider>
        <GraphToolbar
          onRefresh={() => {}}
          isSyncing={true}
          showRewritten={false}
          onToggleRewritten={() => {}}
        />
      </ThemeProvider>
    );
    expect(screen.getByText(/syncing/i)).toBeInTheDocument();
  });

  it("surfaces the theme control on the toolbar (GRAPH-11, Plan 24-09)", () => {
    renderToolbar(
      <GraphToolbar
        onRefresh={() => {}}
        isSyncing={false}
        showRewritten={false}
        onToggleRewritten={() => {}}
      />
    );
    // The reused ThemeSwitcher renders one dot button per theme, each with an
    // aria-label "Switch to {label} theme".
    expect(
      screen.getByRole("button", { name: /switch to tron theme/i })
    ).toBeInTheDocument();
    // All six theme dots are present.
    expect(
      screen.getAllByRole("button", { name: /switch to .+ theme/i })
    ).toHaveLength(6);
  });
});
