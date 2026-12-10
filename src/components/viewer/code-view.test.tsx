import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CodeView } from "./code-view";

const HTML =
  '<pre class="shiki"><code><span class="line">one</span><span class="line">two</span><span class="line">three</span></code></pre>';

const highlighted = () =>
  screen
    .getAllByRole("row")
    .filter((row) => row.classList.contains("bg-accent"))
    .map((row) => row.dataset.lineNum);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("CodeView", () => {
  it("highlights the lines in the URL and follows later changes", () => {
    window.history.replaceState(null, "", "#L2-L3");
    render(<CodeView html={HTML} lineCount={3} />);
    expect(highlighted()).toEqual(["2", "3"]);

    act(() => {
      window.history.replaceState(null, "", "#readme");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(highlighted()).toEqual([]);
  });

  it("links to a line when its number is clicked", () => {
    render(<CodeView html={HTML} lineCount={3} />);
    fireEvent.click(screen.getByText("1", { selector: "td" }));
    expect(window.location.hash).toBe("#L1");
    expect(highlighted()).toEqual(["1"]);
  });
});
