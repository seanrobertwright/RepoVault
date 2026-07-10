// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  GraphProgressSkeleton,
  GraphEmptyState,
  GraphRateLimitState,
  GraphNetworkErrorState,
} from "./graph-states";

afterEach(() => cleanup());

describe("graph-states copy (24-UI-SPEC Copywriting Contract)", () => {
  it("GraphProgressSkeleton renders the exact heading + growing count (GRAPH-02)", () => {
    render(<GraphProgressSkeleton count={7} />);
    expect(screen.getByText("Building graph…")).toBeInTheDocument();
    expect(screen.getByText("7 commits loaded")).toBeInTheDocument();
  });

  it("GraphEmptyState renders the exact empty copy", () => {
    render(<GraphEmptyState />);
    expect(screen.getByText("No commits yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "This repository has no commit history to graph. Push commits, then press Refresh to build the graph."
      )
    ).toBeInTheDocument();
  });

  it("GraphRateLimitState interpolates the passed retryAt into the exact copy (GRAPH-12)", () => {
    render(<GraphRateLimitState retryAt="03:45 PM" />);
    expect(
      screen.getByText(
        "GitHub rate limit reached. The graph will refresh automatically at 03:45 PM local time."
      )
    ).toBeInTheDocument();
  });

  it("GraphNetworkErrorState renders the exact network copy (GRAPH-12)", () => {
    render(<GraphNetworkErrorState />);
    expect(
      screen.getByText(
        "Couldn't reach GitHub. Check your connection and press Refresh to try again."
      )
    ).toBeInTheDocument();
  });
});
