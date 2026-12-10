export interface Formula {
  tex: string;
  /** On a line of its own, and larger. */
  display: boolean;
}

// Matches, in this order: a code block, inline code, an escaped character, a `$$` formula
// and a `$` formula. The first that fits at a position wins, so a `$` in code is passed over.
// As on GitHub, a single `$` only counts when it hugs the formula and has no letter or digit
// on its other side. That leaves "$5 or $10" and "$HOME/$USER" alone.
const CODE_OR_FORMULA =
  /^[ \t>]*(`{3,}|~{3,})[^\n]*(?:\n(?![ \t>]*\1)[^\n]*)*(?:\n[ \t>]*\1[^\n]*)?|(?<!`)(`+)(?!`)(?:(?!\n\s*\n)[\s\S])+?(?<!`)\2(?!`)|\\[\\$`]|\$\$((?:(?!\n\s*\n)[^$])+)\$\$|(?<![\w$])\$(?=[^\s$])((?:\\.|[^$\\\n])+)(?<!\s)\$(?![\w$])/gm;

const CLASS = "language-formula-";

/**
 * Takes the formulas out of Markdown, whose own rules would change them, and leaves an
 * empty `<code>` in the place of each. `formulaOf` finds the formula for such an element.
 */
export function extractMaths(markdown: string): { markdown: string; formulas: Formula[] } {
  const formulas: Formula[] = [];
  const rest = markdown.replace(
    CODE_OR_FORMULA,
    (match, _fence, _ticks, display?: string, inline?: string) => {
      const tex = display ?? inline;
      if (tex === undefined) return match;
      formulas.push({ tex: tex.trim(), display: display !== undefined });
      return `<code class="${CLASS}${formulas.length - 1}"></code>`;
    },
  );
  return { markdown: rest, formulas };
}

export function formulaOf(className: string | undefined, formulas: Formula[]): Formula | undefined {
  return className?.startsWith(CLASS) ? formulas[Number(className.slice(CLASS.length))] : undefined;
}
