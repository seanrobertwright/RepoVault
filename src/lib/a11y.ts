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
