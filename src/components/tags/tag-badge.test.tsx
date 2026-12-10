import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TagBadge } from "./tag-badge";

afterEach(cleanup);

describe("TagBadge", () => {
  it.each(["Enter", " "])("is activated from the keyboard with %j", (key) => {
    const onClick = vi.fn();
    render(<TagBadge name="alpha" color="#ff0000" onClick={onClick} />);

    fireEvent.keyDown(screen.getByRole("button"), { key });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not activate the badge when a key is pressed on its remove button", () => {
    const onClick = vi.fn();
    render(
      <TagBadge name="alpha" color="#ff0000" onClick={onClick} onRemove={vi.fn()} />,
    );

    fireEvent.keyDown(screen.getByRole("button", { name: "Remove tag alpha" }), {
      key: "Enter",
    });

    expect(onClick).not.toHaveBeenCalled();
  });
});
