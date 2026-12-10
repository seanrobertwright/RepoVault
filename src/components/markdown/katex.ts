// Import this file only when there is a formula to draw, so that other pages don't load
// KaTeX, its stylesheet or its fonts.
import katex from "katex";
import "katex/dist/katex.min.css";

/** Shows the TeX itself, marked as an error, when KaTeX can't read it. */
export function drawFormula(tex: string, element: HTMLElement, displayMode: boolean) {
  katex.render(tex, element, { displayMode, throwOnError: false });
}
