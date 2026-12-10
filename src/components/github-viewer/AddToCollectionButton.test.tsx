import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AddToCollectionButton } from "./AddToCollectionButton";

afterEach(cleanup);

describe("AddToCollectionButton", () => {
  it("survives switching between a trending repo and a saved repo", () => {
    const { rerender } = render(<AddToCollectionButton repoId="github:123" />);
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<AddToCollectionButton repoId="saved-repo" />);
    expect(screen.getByRole("button")).toBeTruthy();

    rerender(<AddToCollectionButton repoId="github:123" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
