import type { KeyboardEvent } from "react";

/**
 * Key handler for an element with `role="button"` that cannot be a native
 * `<button>`. Enter and Space run `activate`, as they do on a real button. Keys
 * pressed on a nested control are left to that control.
 */
export function activateOnKey(activate: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    activate();
  };
}

/**
 * A `ref` that focuses a control as it appears. Only for one the user just asked
 * for, such as the search box of a menu they opened. Never for a control that is
 * there when the page loads: that skips the content before it.
 */
export function focusOnMount(element: HTMLElement | null) {
  element?.focus();
}
