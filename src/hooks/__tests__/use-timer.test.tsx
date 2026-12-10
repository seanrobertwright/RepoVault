import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useTimer } from "../use-timer";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useTimer", () => {
  it("runs only the newest callback", () => {
    const calls: string[] = [];
    const { result } = renderHook(() => useTimer());
    result.current(() => calls.push("first"), 100);
    vi.advanceTimersByTime(50);
    result.current(() => calls.push("second"), 100);

    vi.advanceTimersByTime(99);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual(["second"]);
  });

  it("is cleared when the component unmounts", () => {
    const { result, unmount } = renderHook(() => useTimer());
    result.current(() => {}, 100);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
