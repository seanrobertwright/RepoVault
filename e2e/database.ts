import { resolve } from "node:path";

/**
 * The end-to-end tests' own data folder (git-ignored). playwright.config.ts starts the
 * Rust server on it, which makes the database; the specs seed it directly. It is never
 * the developer's data folder.
 */
export const E2E_DATA_DIR = resolve(__dirname, "data");

/** The database file that the server keeps in its data folder. */
export const E2E_DATABASE_URL = `file:${resolve(E2E_DATA_DIR, "dev.db").replaceAll("\\", "/")}`;
