// @vitest-environment node
import { describe, expect, it } from "vitest";
import { errorMessage, hasErrorCode } from "@/lib/errors";

describe("errorMessage", () => {
  it("returns an error's message", () => {
    expect(errorMessage(new Error("boom"), "fallback")).toBe("boom");
  });

  it.each([new Error(""), "text", null, undefined, { message: "not an Error" }])(
    "falls back for %s",
    (thrown) => expect(errorMessage(thrown, "fallback")).toBe("fallback"),
  );
});

describe("hasErrorCode", () => {
  it("matches only the given code", () => {
    const error = Object.assign(new Error(), { code: "P2002" });
    expect(hasErrorCode(error, "P2002")).toBe(true);
    expect(hasErrorCode(error, "P2025")).toBe(false);
  });

  it.each([new Error("no code"), "P2002", null, undefined])("is false for %s", (thrown) =>
    expect(hasErrorCode(thrown, "P2002")).toBe(false),
  );
});
