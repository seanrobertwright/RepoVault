/** The parts of a Markdown syntax tree that are used here. */
interface Node {
  type: string;
  value?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: object;
}

// Matches, in this order: an escaped character, a `$$` formula and a `$` formula.
// As on GitHub, a single `$` only counts when it hugs the formula and has no letter or digit
// on its other side. That leaves "$5 or $10" and "$HOME/$USER" alone.
const FORMULA =
  /\\[\\$]|\$\$((?:(?!\n\s*\n)[^$])+)\$\$|(?<![\w$])\$(?=[^\s$])((?:\\.|[^$\\\n])+)(?<!\s)\$(?![\w$])/g;

// HTML elements that show their text as it was typed.
const CODE_TAG = /<(\/?)(?:code|pre|kbd|samp|tt)\b/gi;

// Stands for a formula while the rest of the Markdown is read. Unicode reserves these two
// characters for use inside a program, so they mean nothing to Markdown.
const placeholder = (index: number) => `﷐${index}﷑`;
const PLACEHOLDER = /﷐(\d+)﷑/;

/**
 * Finds where each `$` in ordinary text is. That leaves out code, HTML tags, blocks of HTML,
 * images and the addresses of links, where a formula can't be drawn.
 */
function dollarsInText(tree: Node, markdown: string): Set<number> {
  const dollars = new Set<number>();
  let openCodeTags = 0;

  function visit(node: Node) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;

    if (node.type === "html") {
      for (const [, slash] of (node.value ?? "").matchAll(CODE_TAG)) {
        openCodeTags = Math.max(0, openCodeTags + (slash ? -1 : 1));
      }
    } else if (node.type === "text" && openCodeTags === 0 && start !== undefined) {
      for (let at = markdown.indexOf("$", start); at !== -1 && at < end!; ) {
        dollars.add(at);
        at = markdown.indexOf("$", at + 1);
      }
    }

    // The text of a link without brackets is its address.
    const isBareAddress = node.type === "link" && start !== undefined && markdown[start] !== "[";
    if (!isBareAddress) node.children?.forEach(visit);
  }

  visit(tree);
  return dollars;
}

/** Puts an element in the place of each formula: a `<code>` that holds its TeX. */
function insertFormulas(node: Node, formulas: Node[]) {
  node.children = node.children?.flatMap((child) => {
    if (child.type !== "text") {
      insertFormulas(child, formulas);
      return [child];
    }
    // `split` puts the captured numbers at the odd places.
    return (child.value ?? "")
      .split(PLACEHOLDER)
      .map((part, i) => (i % 2 ? formulas[Number(part)] : { type: "text", value: part }))
      .filter((part) => part !== undefined && part.value !== "");
  });
}

/**
 * A remark plugin that turns `$…$` and `$$…$$` into `<code class="math-inline">` and
 * `<code class="math-display">`. Markdown's own rules would change the TeX, so this takes the
 * formulas out of the source, reads what is left again, and puts them back as elements.
 */
export function remarkMaths(this: unknown) {
  const processor = this as { parse: (markdown: string) => Node };

  return (tree: object, file: { value: unknown }): object => {
    // The parser doesn't count a byte order mark in its offsets.
    const markdown = String(file.value).replace(/^\uFEFF/, "");
    const dollars = dollarsInText(tree as Node, markdown);
    const formulas: Node[] = [];
    let rest = "";
    let copied = 0;

    FORMULA.lastIndex = 0;
    for (let match = FORMULA.exec(markdown); match; match = FORMULA.exec(markdown)) {
      const [source, display, inline] = match;
      const tex = display ?? inline;
      if (tex === undefined) continue;

      if (!dollars.has(match.index) || !dollars.has(FORMULA.lastIndex - 1)) {
        // The next formula may start inside this match.
        FORMULA.lastIndex = match.index + 1;
        continue;
      }
      rest += markdown.slice(copied, match.index) + placeholder(formulas.length);
      copied = match.index + source.length;
      formulas.push({
        type: "maths",
        data: {
          hName: "code",
          hProperties: { className: [display === undefined ? "math-inline" : "math-display"] },
          hChildren: [{ type: "text", value: tex.trim() }],
        },
      });
    }
    if (formulas.length === 0) return tree;

    const withoutFormulas = processor.parse(rest + markdown.slice(copied));
    insertFormulas(withoutFormulas, formulas);
    return withoutFormulas;
  };
}
