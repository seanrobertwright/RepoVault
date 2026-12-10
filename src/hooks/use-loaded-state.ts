import { useState } from "react";

/**
 * State that starts as `loaded`, and starts again whenever `loaded` is a new object,
 * even one with equal contents. A refresh passes a new object. A render that isn't
 * a refresh must pass the same one.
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
