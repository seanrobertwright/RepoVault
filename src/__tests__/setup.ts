import "@testing-library/jest-dom/vitest";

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
