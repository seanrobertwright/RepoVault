import { describe, it, expect } from "vitest";
import {
  SCAN_TESTS,
  SCAN_PRESETS,
  type Finding,
  type SeverityCounts,
  type ReportGrade,
  type ScanTestId,
} from "../types";

describe("security types", () => {
  it("defines all 10 scan tests", () => {
    expect(SCAN_TESTS).toHaveLength(10);
  });

  it("defines local and github scan groups", () => {
    const local = SCAN_TESTS.filter((t) => t.group === "local");
    const github = SCAN_TESTS.filter((t) => t.group === "github");
    expect(local).toHaveLength(7);
    expect(github).toHaveLength(3);
  });

  it("defines quick preset with 3 tests", () => {
    expect(SCAN_PRESETS.quick.tests).toHaveLength(3);
    expect(SCAN_PRESETS.quick.tests).toContain("secrets");
    expect(SCAN_PRESETS.quick.tests).toContain("license");
    expect(SCAN_PRESETS.quick.tests).toContain("dependabot");
  });

  it("defines full preset with all 10 tests", () => {
    expect(SCAN_PRESETS.full.tests).toHaveLength(10);
  });

  it("each scan test has required fields", () => {
    for (const test of SCAN_TESTS) {
      expect(test.id).toBeTruthy();
      expect(test.name).toBeTruthy();
      expect(test.description).toBeTruthy();
      expect(["local", "github"]).toContain(test.group);
    }
  });
});
