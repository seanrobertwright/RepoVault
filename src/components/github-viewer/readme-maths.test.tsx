import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReadmeViewer } from "./ReadmeViewer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Opens a README, and waits for its formulas to be drawn. */
async function open(readme: string, formulas: number) {
  vi.stubGlobal("fetch", async () => Response.json({ content: `${readme}\n\nThe end.` }));
  const { container } = render(<ReadmeViewer repoId="r1" owner="octo" name="busy" />);
  await screen.findByText("The end.");
  // KaTeX loads on first use, which can take over the default 1 s on a busy CI runner.
  await vi.waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(formulas), {
    timeout: 5_000,
  });
  return container;
}

/** The TeX that KaTeX was given, which it keeps for screen readers and copying. */
const tex = (container: HTMLElement) =>
  [...container.querySelectorAll("annotation")].map((node) => node.textContent);

describe("maths in a README", () => {
  it.each([
    ["in a sentence", "Here $a_1 * b_1 * c$ is short.", "a_1 * b_1 * c", false],
    ["next to punctuation", "It holds ($x < y$).", "x < y", false],
    ["with an escaped dollar sign", String.raw`Pay $\$5 + x$ now.`, String.raw`\$5 + x`, false],
    ["on its own lines", "$$\na \\\\\nb\n$$", "a \\\\\nb", true],
    ["with lines that look like a list", "$$\na\n+ b\n- c\n$$", "a\n+ b\n- c", true],
    ["that holds what looks like a tag", "Here $a<b>c$ is short.", "a<b>c", false],
    ["in bold text", "This is **$x$**.", "x", false],
    ["in a table", "| a |\n| - |\n| $|x|$ |", "|x|", false],
    ["in the text of a link", "See [$x$](https://example.com).", "x", false],
    ["after a price in code", "Run `echo $5` for $x$.", "x", false],
    ["after a byte order mark", "\uFEFF$x$ is short.", "x", false],
    ["in a math block", "```math\n\\frac{1}{2}\n```", "\\frac{1}{2}", true],
  ])("draws a formula %s", async (_where, readme, formula, display) => {
    const container = await open(readme, 1);

    expect(tex(container)).toEqual([formula]);
    expect(container.querySelector(".katex-display") !== null).toBe(display);
    expect(container.querySelector("pre")).toBeNull();
  });

  it.each([
    ["prices", "It costs $5 or $10, or $5-$10 for two."],
    ["dollar signs in two paragraphs", "Cheap is $$ here.\n\nDear is $$$ there.", "Cheap is $$ here."],
    ["shell variables", "Set $HOME/$USER and $A $B."],
    ["escaped dollar signs", String.raw`Between \$x\$ signs.`, "Between $x$ signs."],
    ["inline code", "Run `echo $x$ now`.", "Run echo $x$ now."],
    ["a code block", "```sh\necho $x$ $$y$$\n```", "echo $x$ $$y$$"],
    ["an indented code block", "Run:\n\n    echo $x$ now", "echo $x$ now"],
    ["an HTML code block", "<pre>\necho $x$ now\n</pre>", "echo $x$ now"],
    ["HTML code in a sentence", "Run <code>echo $x$ now</code>.", "Run echo $x$ now."],
    ["HTML keys", "Press <kbd>$</kbd> or <kbd>$</kbd>.", "Press $ or $."],
    ["a bare address", "See https://example.com/$x$ now.", "See https://example.com/$x$ now."],
  ])("leaves %s alone", async (_what, readme, shown = readme) => {
    const container = await open(readme, 0);

    expect(container.textContent).toContain(shown);
  });

  it.each([
    ["Markdown", "![$x$](https://example.com/$y$.png)"],
    ["HTML", '<img alt="$x$" src="https://example.com/$y$.png">'],
  ])("keeps the dollar signs of an image in %s", async (_how, readme) => {
    await open(readme, 0);

    expect(screen.getByRole("img", { name: "$x$" }).getAttribute("src")).toBe(
      "https://example.com/$y$.png",
    );
  });

  it.each([
    ["a link", "[here](https://example.com/$y$)"],
    ["a link defined elsewhere", "[here][$x$]\n\n[$x$]: https://example.com/$y$"],
    ["an HTML link", '<a href="https://example.com/$y$">here</a>'],
  ])("keeps the dollar signs in the address of %s", async (_what, readme) => {
    await open(readme, 0);

    expect(screen.getByRole("link", { name: "here" }).getAttribute("href")).toBe(
      "https://example.com/$y$",
    );
  });

  it("doesn't take a README's own HTML for one of its formulas", async () => {
    const container = await open(
      'Here $x$, <code class="language-formula-0">a</code> and <code class="language-formula-">b</code>.',
      1,
    );

    expect(container.textContent).toContain(", a and b.");
  });

  it("shows a formula it can't read as it was written", async () => {
    const container = await open(String.raw`Broken: $\frac{1$ here.`, 0);

    expect(container.textContent).toContain(String.raw`\frac{1`);
  });
});
