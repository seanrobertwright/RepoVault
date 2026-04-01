// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createFinding, walkFiles, matchPattern } from "../base";

describe("createFinding", () => {
  it("creates a finding with all required fields", () => {
    const finding = createFinding("secrets", "Secrets Detection", "critical", "AWS key found", {
      file: ".env",
      line: 14,
    });
    expect(finding).toEqual({
      testId: "secrets",
      testName: "Secrets Detection",
      severity: "critical",
      message: "AWS key found",
      file: ".env",
      line: 14,
    });
  });

  it("creates a finding with optional fields omitted", () => {
    const finding = createFinding("license", "License Compliance", "info", "MIT license detected");
    expect(finding.file).toBeUndefined();
    expect(finding.line).toBeUndefined();
  });
});

describe("matchPattern", () => {
  it("matches a regex pattern against content", () => {
    const matches = matchPattern("AKIA3EXAMPLEKEY12345", /AKIA[A-Z0-9]{16}/g);
    expect(matches).toHaveLength(1);
  });

  it("returns empty array for no matches", () => {
    const matches = matchPattern("no secrets here", /AKIA[A-Z0-9]{16}/g);
    expect(matches).toHaveLength(0);
  });

  it("returns multiple matches", () => {
    const content = "eval(foo)\nexec(bar)\neval(baz)";
    const matches = matchPattern(content, /\b(eval|exec)\s*\(/g);
    expect(matches).toHaveLength(3);
  });
});
