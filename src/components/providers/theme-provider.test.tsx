import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { THEME_STORAGE_KEY } from "@/lib/appearance";
import { ThemeProvider, useTheme } from "./theme-provider";

function Probe() {
  const { theme, setTheme } = useTheme();
  return <button onClick={() => setTheme("clu")}>{theme}</button>;
}
const show = () =>
  render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  );
const shown = () => [
  screen.getByRole("button").textContent,
  document.documentElement.dataset.theme,
];

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("ThemeProvider", () => {
  it.each([
    [null, "tron"],
    ["ares", "ares"],
    ["not-a-theme", "tron"],
  ])("with %s stored, applies %s", (stored, expected) => {
    if (stored) localStorage.setItem(THEME_STORAGE_KEY, stored);
    show();
    expect(shown()).toEqual([expected, expected]);
  });

  it("applies a new choice and remembers it", () => {
    show();
    fireEvent.click(screen.getByRole("button"));
    expect(shown()).toEqual(["clu", "clu"]);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("clu");
  });

  it("never shows the default theme while hydrating a page with a stored one", async () => {
    // What each render finds on the root element, as the chart colours do.
    const seen: Array<string | undefined> = [];
    function Reader() {
      const { theme } = useTheme();
      seen.push(document.documentElement.dataset.theme);
      return <p>{theme}</p>;
    }
    const app = (
      <ThemeProvider>
        <Reader />
      </ThemeProvider>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(app);
    expect(container.textContent).toBe("tron");

    // The root layout's script runs before React.
    localStorage.setItem(THEME_STORAGE_KEY, "ares");
    document.documentElement.dataset.theme = "ares";
    seen.length = 0;
    const root = await act(async () => hydrateRoot(container, app));

    expect(container.textContent).toBe("ares");
    expect(new Set(seen)).toEqual(new Set(["ares"]));
    await act(async () => root.unmount());
  });
});
