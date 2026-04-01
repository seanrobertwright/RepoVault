import { describe, it, expect } from "vitest";
import { getLocalScanner, getGitHubScanner, LOCAL_SCANNER_IDS, GITHUB_SCANNER_IDS } from "../index";

describe("scanner registry", () => {
  it("registers all 6 local scanners", () => {
    expect(LOCAL_SCANNER_IDS).toHaveLength(6);
    for (const id of LOCAL_SCANNER_IDS) {
      expect(getLocalScanner(id)).toBeTypeOf("function");
    }
  });

  it("registers all 3 GitHub scanners", () => {
    expect(GITHUB_SCANNER_IDS).toHaveLength(3);
    for (const id of GITHUB_SCANNER_IDS) {
      expect(getGitHubScanner(id)).toBeTypeOf("function");
    }
  });

  it("returns undefined for unknown scanner ID", () => {
    expect(getLocalScanner("unknown" as never)).toBeUndefined();
  });
});
