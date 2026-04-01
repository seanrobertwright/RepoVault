import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { createFinding } from "./base";
import type { Finding } from "../types";

const TEST_ID = "license";
const TEST_NAME = "License Compliance";

const LICENSE_FILES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "COPYING"];
const LICENSE_TYPES: { pattern: RegExp; name: string }[] = [
  { pattern: /MIT License/i, name: "MIT" },
  { pattern: /Apache License.*2\.0/i, name: "Apache-2.0" },
  { pattern: /GNU GENERAL PUBLIC LICENSE.*Version 3/i, name: "GPL-3.0" },
  { pattern: /GNU GENERAL PUBLIC LICENSE.*Version 2/i, name: "GPL-2.0" },
  { pattern: /BSD 3-Clause/i, name: "BSD-3-Clause" },
  { pattern: /BSD 2-Clause/i, name: "BSD-2-Clause" },
  { pattern: /ISC License/i, name: "ISC" },
  { pattern: /Mozilla Public License.*2\.0/i, name: "MPL-2.0" },
  { pattern: /GNU AFFERO GENERAL PUBLIC/i, name: "AGPL-3.0" },
  { pattern: /GNU LESSER GENERAL PUBLIC/i, name: "LGPL" },
];

export async function scanLicense(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const entries = await readdir(repoDir);

  // Check for license file
  const licenseFile = entries.find((e) => LICENSE_FILES.includes(e.toUpperCase()) || LICENSE_FILES.includes(e));
  if (licenseFile) {
    const content = await readFile(join(repoDir, licenseFile), "utf-8");
    const detected = LICENSE_TYPES.find((lt) => lt.pattern.test(content));
    findings.push(createFinding(TEST_ID, TEST_NAME, "info",
      detected ? `${detected.name} license detected in ${licenseFile}` : `License file found (${licenseFile}) but type could not be determined`, {
        file: licenseFile,
      }));
  } else {
    findings.push(createFinding(TEST_ID, TEST_NAME, "high",
      "No license file found in repository root", {
        remediation: "Add a LICENSE file. Without a license, the code is under exclusive copyright by default.",
      }));
  }

  // Check for SECURITY.md
  const hasSecurityMd = entries.some((e) => e.toUpperCase() === "SECURITY.MD");
  if (hasSecurityMd) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "info", "SECURITY.md found — security policy is documented", {
      file: "SECURITY.md",
    }));
  }

  return findings;
}
