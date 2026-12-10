"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface RadioTileOption<T extends string> {
  value: T;
  /** Accessible name. */
  label: string;
  /** What the tile shows. Leave out for a plain swatch. */
  content?: ReactNode;
  style?: CSSProperties;
}

interface RadioTilesProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<RadioTileOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  tileClassName?: (selected: boolean) => string;
}

/**
 * Pick exactly one of a few tiles, such as colour swatches. Native radio buttons
 * sit behind the tiles, so the arrow keys work and the choice is announced.
 */
export function RadioTiles<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  tileClassName,
}: RadioTilesProps<T>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={className}>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            "relative cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring",
            tileClassName?.(option.value === value),
          )}
          style={option.style}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            aria-label={option.label}
            className="sr-only"
          />
          {option.content}
        </label>
      ))}
    </div>
  );
}
