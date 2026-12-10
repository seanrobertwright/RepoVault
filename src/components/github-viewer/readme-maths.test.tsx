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
  await vi.waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(formulas));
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
  ])("leaves %s alone", async (_what, readme, shown = readme) => {
    const container = await open(readme, 0);

    expect(container.textContent).toContain(shown);
  });

  it("shows a formula it can't read as it was written", async () => {
    const container = await open(String.raw`Broken: $\frac{1$ here.`, 0);

    expect(container.textContent).toContain(String.raw`\frac{1`);
  });
});
