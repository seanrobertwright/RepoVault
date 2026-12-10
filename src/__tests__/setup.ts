import "@testing-library/jest-dom/vitest";
import { inject } from "vitest";

// Every run uses the throwaway database made by global-setup.ts. This replaces
// any DATABASE_URL from the shell. A developer's .env is never loaded.
process.env.DATABASE_URL = inject("databaseUrl");

// Mock environment variables for tests
process.env.AI_ENCRYPTION_KEY = "test-encryption-key-32-bytes-xx";

// Node 25+ defines its own `localStorage` global, which is undefined unless
// --localstorage-file is passed. Vitest keeps existing globals when it installs
// jsdom, so Node's hides jsdom's. Put jsdom's storage back.
const { jsdom } = globalThis as { jsdom?: { window: Window } };
if (jsdom) {
  for (const key of ["localStorage", "sessionStorage"] as const) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: jsdom.window[key],
    });
  }
}
