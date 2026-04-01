import { describe, it, expect } from "vitest";
import { calculateScore, deriveGrade, deriveRecommendation } from "../scoring";
import type { SeverityCounts } from "../types";

describe("calculateScore", () => {
  it("returns 100 for zero findings", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(100);
  });

  it("subtracts 20 per critical", () => {
    const counts: SeverityCounts = { critical: 2, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(60);
  });

  it("subtracts 8 per high", () => {
    const counts: SeverityCounts = { critical: 0, high: 3, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(76);
  });

  it("subtracts 3 per medium", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 5, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(85);
  });

  it("subtracts 1 per low, ignores info", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 4, info: 10 };
    expect(calculateScore(counts)).toBe(96);
  });

  it("floors at 0", () => {
    const counts: SeverityCounts = { critical: 10, high: 0, medium: 0, low: 0, info: 0 };
    expect(calculateScore(counts)).toBe(0);
  });

  it("combines all weights", () => {
    const counts: SeverityCounts = { critical: 1, high: 2, medium: 3, low: 2, info: 5 };
    expect(calculateScore(counts)).toBe(53);
  });
});

describe("deriveGrade", () => {
  it("returns critical when score < 50", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(30, counts)).toBe("critical");
  });

  it("returns critical when any critical findings exist", () => {
    const counts: SeverityCounts = { critical: 1, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(80, counts)).toBe("critical");
  });

  it("returns warning when score < 80", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(70, counts)).toBe("warning");
  });

  it("returns warning when any high findings exist", () => {
    const counts: SeverityCounts = { critical: 0, high: 1, medium: 0, low: 0, info: 0 };
    expect(deriveGrade(90, counts)).toBe("warning");
  });

  it("returns warning when 5+ medium findings", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 5, low: 0, info: 0 };
    expect(deriveGrade(85, counts)).toBe("warning");
  });

  it("returns healthy when score >= 80 and no critical/high and < 5 medium", () => {
    const counts: SeverityCounts = { critical: 0, high: 0, medium: 2, low: 3, info: 5 };
    expect(deriveGrade(91, counts)).toBe("healthy");
  });
});

describe("deriveRecommendation", () => {
  it("maps critical to reject", () => {
    expect(deriveRecommendation("critical")).toEqual({
      recommendation: "reject",
      reason: "Critical security issues found — immediate action required",
    });
  });

  it("maps warning to review", () => {
    expect(deriveRecommendation("warning")).toEqual({
      recommendation: "review",
      reason: "Security concerns detected — manual review recommended",
    });
  });

  it("maps healthy to approve", () => {
    expect(deriveRecommendation("healthy")).toEqual({
      recommendation: "approve",
      reason: "No significant security issues detected",
    });
  });
});
