import { useState } from "react";

/**
 * State that starts as `loaded`, and starts again whenever the page is refreshed
 * with data that differs. `loaded` must keep its identity between renders.
 */
export function useLoadedState<T extends object>(loaded: T) {
  const [state, setState] = useState(loaded);
  const [seen, setSeen] = useState(loaded);
  if (loaded !== seen) {
    setSeen(loaded);
    setState(loaded);
  }
  return [state, setState] as const;
}
