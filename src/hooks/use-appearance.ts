import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useHydrated } from "./use-hydrated";

const neverChanges = () => () => {};

interface AppearanceSetting<T extends string> {
  /** Name in `document.documentElement.dataset`, which the stylesheet keys on. */
  attribute: string;
  storageKey: string;
  options: ReadonlyArray<{ readonly id: T }>;
  fallback: T;
}

/**
 * An appearance setting kept in localStorage and applied to the root element.
 * Returns the current value and a setter. Without valid storage it is `fallback`.
 *
 * Components read the resulting CSS colours while they render, so the setter
 * changes the root element before React renders again. While React hydrates its
 * markup the value is `fallback`, and the root element keeps what the script in
 * the root layout put there.
 */
export function useAppearance<T extends string>({
  attribute,
  storageKey,
  options,
  fallback,
}: AppearanceSetting<T>): [T, (value: T) => void] {
  const hydrated = useHydrated();
  const [chosen, setChosen] = useState<T | null>(null);
  const stored = useSyncExternalStore(
    neverChanges,
    () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value = chosen ?? options.find(({ id }) => id === stored)?.id ?? fallback;

  useEffect(() => {
    if (hydrated) document.documentElement.dataset[attribute] = value;
  }, [hydrated, attribute, value]);

  const choose = useCallback(
    (next: T) => {
      document.documentElement.dataset[attribute] = next;
      setChosen(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // localStorage unavailable: the choice lasts until the page closes.
      }
    },
    [attribute, storageKey],
  );

  return [value, choose];
}
