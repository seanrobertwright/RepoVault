import { describe, it, expect, vi, afterEach } from "vitest";
import { cssColorToNumber, readLaneColors, laneColorFor } from "./theme-colors";

// GRAPH-11 / D-11 / D-12 runtime theme colors. Only the jsdom-safe branches are
// unit-tested here: the hex fast-path, the empty/garbage fallback, mod-5 lane
// cycling, and `readLaneColors` mapping `--chart-1..5` → number[] (CSS stays the
// single source of truth, D-12). The oklch/hsl/rgb → tint getImageData pixel read
// needs a real browser (jsdom returns a null 2d context, RESEARCH Pitfall 5) and
// is UAT-verified (24-10, Lane A re-test).

afterEach(() => {
  vi.restoreAllMocks();
});

describe("laneColorFor mod-5 lane cycling (D-11)", () => {
  const C = [0x11, 0x22, 0x33, 0x44, 0x55];
  it("returns the color at laneIdx % 5", () => {
    expect(laneColorFor(0, C)).toBe(C[0]);
    expect(laneColorFor(4, C)).toBe(C[4]);
    expect(laneColorFor(5, C)).toBe(C[0]); // wraps
    expect(laneColorFor(12, C)).toBe(C[2]); // 12 % 5 = 2
  });
});

describe("cssColorToNumber hex fast-path (jsdom-safe)", () => {
  it("parses a 6-digit hex string to its numeric value", () => {
    expect(cssColorToNumber("#22c55e")).toBe(0x22c55e);
    expect(cssColorToNumber("#3b82f6")).toBe(0x3b82f6);
  });
  it("trims surrounding whitespace before parsing", () => {
    expect(cssColorToNumber("  #ffffff  ")).toBe(0xffffff);
  });
  it("returns a defined fallback (never NaN) for empty or unparseable input", () => {
    expect(Number.isNaN(cssColorToNumber(""))).toBe(false);
    expect(Number.isNaN(cssColorToNumber("not-a-color"))).toBe(false);
    // fallback is stable across the two garbage inputs
    expect(cssColorToNumber("")).toBe(cssColorToNumber("still-not-a-color"));
  });
});

describe("readLaneColors maps --chart-1..5 to a length-5 number[]", () => {
  it("reads exactly --chart-1..5 in order (chart-N → index N-1)", () => {
    const tokens: Record<string, string> = {
      "--chart-1": "#111111",
      "--chart-2": "#222222",
      "--chart-3": "#333333",
      "--chart-4": "#444444",
      "--chart-5": "#555555",
    };
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      getPropertyValue: (prop: string) => tokens[prop] ?? "",
    } as unknown as CSSStyleDeclaration);

    const colors = readLaneColors();
    expect(colors).toHaveLength(5);
    expect(colors).toEqual([0x111111, 0x222222, 0x333333, 0x444444, 0x555555]);
  });
});
