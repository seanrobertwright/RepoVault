// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// What the guide to the CLI image must tell a person, and where they find it.

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n").replace(/\s+/g, " ");

describe("docs/cli-image.md", () => {
  const guide = () => read("docs/cli-image.md");

  it("says the person builds the image, and that we don't publish it", () => {
    expect(guide()).toContain("You build this image yourself. We don't publish it");
    expect(guide()).toContain("docker build -f Dockerfile.cli");
  });

  it("says the programs need an allowlist of exactly one person", () => {
    expect(guide()).toContain("the allowlist has exactly one person");
  });

  it("says whether sign-ins saved by 1.x still work, and which test shows it", () => {
    expect(guide()).toContain("sign-ins saved by 1.x still work");
    expect(guide()).toContain("docker/cli-image.test.ts");
  });

  it("is linked from the README, the upgrade guide and the guide to the command-line tools", () => {
    expect(read("README.md")).toContain("(docs/cli-image.md)");
    expect(read("docs/upgrading-to-2.md")).toContain("(cli-image.md)");
    expect(read("docs/ai-command-line-tools.md")).toContain("(cli-image.md)");
  });
});
