// @vitest-environment node
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { THEME_SCRIPT } from "@/lib/appearance";
import { securityHeaders } from "../security-headers";

it("allows the theme script, the only inline one, by its hash", () => {
  const hash = createHash("sha256").update(THEME_SCRIPT).digest("base64");
  const rules = securityHeaders()["content-security-policy"].split("; ");

  expect(rules).toContain(`script-src 'self' 'sha256-${hash}'`);
  expect(rules).toContain("default-src 'self'");
});
