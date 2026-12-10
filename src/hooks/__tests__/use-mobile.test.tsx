import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIsMobile } from "../use-mobile";

describe("useIsMobile", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows the window across the breakpoint", () => {
    const queries = new EventTarget();
    vi.stubGlobal("matchMedia", () => queries);
    vi.stubGlobal("innerWidth", 1024);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    vi.stubGlobal("innerWidth", 767);
    act(() => void queries.dispatchEvent(new Event("change")));
    expect(result.current).toBe(true);
  });
});
