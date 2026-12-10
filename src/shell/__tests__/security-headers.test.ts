// @vitest-environment node
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { THEME_SCRIPT } from "@/lib/appearance";
import headers from "../security-headers.json";

it("allows the theme script, the only inline one, by its hash", () => {
  const hash = createHash("sha256").update(THEME_SCRIPT).digest("base64");
  expect(headers["content-security-policy"]["script-src"]).toEqual(["'self'", `'sha256-${hash}'`]);
});
