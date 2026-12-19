// @vitest-environment node
import { describe, expect, it } from "vitest";
import { errorMessage } from "@/lib/errors";

describe("errorMessage", () => {
  it("returns an error's message", () => {
    expect(errorMessage(new Error("boom"), "fallback")).toBe("boom");
  });

  it.each([new Error(""), "text", null, undefined, { message: "not an Error" }])(
    "falls back for %s",
    (thrown) => expect(errorMessage(thrown, "fallback")).toBe("fallback"),
  );
});
