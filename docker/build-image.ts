import { execFileSync } from "node:child_process";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    image: string;
  }
}

/**
 * Builds the app image from the working tree. Set REPOVAULT_TEST_IMAGE to test an
 * image that already exists.
 */
export default function setup(project: TestProject) {
  const existing = process.env.REPOVAULT_TEST_IMAGE;
  const image = existing || "repovault-app:test";
  if (!existing) {
    execFileSync("docker", ["build", "-f", "Dockerfile.app", "-t", image, "."], {
      stdio: "inherit",
    });
  }
  project.provide("image", image);
}
