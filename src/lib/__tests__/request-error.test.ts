// @vitest-environment node
import { describe, expect, it } from "vitest";
import { refusalMessage } from "@/lib/request-error";

describe("refusalMessage", () => {
  it("reads the error of the API's JSON body", async () => {
    const res = Response.json({ error: "Must have admin rights" }, { status: 403 });
    expect(await refusalMessage(res, "fallback")).toBe("Must have admin rights");
  });

  it.each([
    ["an empty error", Response.json({ error: "" }, { status: 500 })],
    ["no error", Response.json({}, { status: 500 })],
    ["a body that is not JSON", new Response("<html>", { status: 502 })],
  ])("falls back for %s", async (_, res) => {
    expect(await refusalMessage(res, "fallback")).toBe("fallback");
  });
});
