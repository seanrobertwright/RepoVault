import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { RateLimitNotice } from "./rate-limit-notice";

const NOW = 1_800_000_000; // epoch seconds

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RateLimitNotice", () => {
  it("counts down, then offers a retry and stops its timer", () => {
    render(<RateLimitNotice resetAt={NOW + 61} onRetry={() => {}} />);
    expect(screen.getByText("01:01")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(19_000));
    expect(screen.getByText("42s")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();

    act(() => vi.advanceTimersByTime(42_000));
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([undefined, NOW - 5])("offers a retry at once when resetAt is %s", (resetAt) => {
    render(<RateLimitNotice resetAt={resetAt} onRetry={() => {}} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows no time on the server, where the clock may differ", () => {
    expect(renderToString(<RateLimitNotice resetAt={NOW + 61} onRetry={() => {}} />)).toContain(
      "shortly",
    );
  });
});
