"use client";

import { useEffect, useRef } from "react";

interface MathsProps {
  tex: string;
  /** On a line of its own, and larger. */
  display: boolean;
}

/** Draws a formula. The TeX shows until KaTeX has loaded. */
export function Maths({ tex, display }: MathsProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    void import("./katex").then(({ drawFormula }) => {
      if (!cancelled && ref.current) drawFormula(tex, ref.current, display);
    });
    return () => {
      cancelled = true;
    };
  }, [tex, display]);

  return <span ref={ref}>{tex}</span>;
}
