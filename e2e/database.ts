import { resolve } from "node:path";

/**
 * The end-to-end tests' own database (git-ignored). playwright.config.ts migrates
 * it and starts the app on it; the specs seed it directly. It is never the
 * developer's DATABASE_URL.
 */
export const E2E_DATABASE_URL = `file:${resolve(__dirname, "test.db").replaceAll("\\", "/")}`;
