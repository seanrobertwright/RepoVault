import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ApprovalPrompt } from "../approval-prompt";

const ACTION = "Save acme/alpha to your vault";

describe("ApprovalPrompt", () => {
  it("says what Scout will do, and announces it to screen readers", () => {
    render(<ApprovalPrompt action={ACTION} onAnswer={vi.fn()} />);

    const prompt = screen.getByRole("group", { name: "Scout asks to change your data" });
    expect(prompt).toHaveTextContent(ACTION);
    expect(screen.getByRole("alert")).toHaveTextContent(ACTION);
  });

  it.each([
    ["Allow", true],
    ["Deny", false],
  ])("answers with %s", (name, allow) => {
    const onAnswer = vi.fn();
    render(<ApprovalPrompt action={ACTION} onAnswer={onAnswer} />);

    fireEvent.click(screen.getByRole("button", { name }));

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(allow);
  });

  it("takes the keyboard's focus without choosing, and offers both answers to it", () => {
    const onAnswer = vi.fn();
    render(<ApprovalPrompt action={ACTION} onAnswer={onAnswer} />);

    const prompt = screen.getByRole("group", { name: "Scout asks to change your data" });
    // Focus moves to the prompt, not to a button, so a key meant for something else
    // answers nothing.
    expect(prompt).toHaveFocus();
    fireEvent.keyDown(prompt, { key: "Enter" });
    expect(onAnswer).not.toHaveBeenCalled();
    // Both are native buttons in the tab order, after the prompt.
    for (const name of ["Allow", "Deny"]) {
      const button = screen.getByRole("button", { name });
      expect(button.tabIndex).toBe(0);
      expect(prompt.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_CONTAINED_BY).toBeTruthy();
    }
  });

  it("answers once, however often it is pressed", () => {
    const onAnswer = vi.fn();
    render(<ApprovalPrompt action={ACTION} onAnswer={onAnswer} />);

    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));

    expect(onAnswer).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Allow" })).toBeDisabled();
  });
});
