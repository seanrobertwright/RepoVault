// @vitest-environment node
import { describe, it, expect } from "vitest";
import { computeTooltipPosition } from "./tooltip-position";

const CARD = { left: 0, top: 0, right: 800, bottom: 600 };

describe("computeTooltipPosition", () => {
  it("defaults to above-right of the cursor by 8px", () => {
    expect(
      computeTooltipPosition({ x: 100, y: 100 }, { w: 180, h: 44 }, CARD)
    ).toEqual({ left: 108, top: 100 - 44 - 8 });
  });

  it("flips horizontally near the right edge so left + w <= right", () => {
    const { left } = computeTooltipPosition(
      { x: 790, y: 300 },
      { w: 180, h: 44 },
      CARD
    );
    expect(left + 180).toBeLessThanOrEqual(CARD.right);
  });

  it("flips below the cursor near the top edge so top >= card top", () => {
    const { top } = computeTooltipPosition(
      { x: 100, y: 10 },
      { w: 180, h: 44 },
      CARD
    );
    expect(top).toBeGreaterThanOrEqual(CARD.top);
  });

  it("clamps the result fully within the card bounds", () => {
    const { left, top } = computeTooltipPosition(
      { x: 799, y: 599 },
      { w: 180, h: 44 },
      CARD
    );
    expect(left).toBeGreaterThanOrEqual(CARD.left);
    expect(left + 180).toBeLessThanOrEqual(CARD.right);
    expect(top).toBeGreaterThanOrEqual(CARD.top);
    expect(top + 44).toBeLessThanOrEqual(CARD.bottom);
  });
});
