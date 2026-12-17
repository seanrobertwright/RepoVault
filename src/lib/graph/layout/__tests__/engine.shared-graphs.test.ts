// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { layout } from "@/lib/graph/layout";
import type { LayoutCommit, LayoutInput, LayoutResult } from "@/lib/graph/layout";

/**
 * The test graphs that the TypeScript engine and the Rust one (crates/core/tests/layout.rs)
 * both read. Each file holds the commits, the stored positions to keep when it has
 * `frozen`, and the layout both engines must give.
 */
const FX = join(process.cwd(), "src", "__tests__", "fixtures", "layout");

interface SharedGraph {
  name: string;
  commits: LayoutCommit[];
  refs: LayoutInput["refs"];
  frozen?: { sha: string; laneIdx: number; row: number }[];
  expected: LayoutResult;
}

const graphs: SharedGraph[] = readdirSync(FX)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => JSON.parse(readFileSync(join(FX, file), "utf8")) as SharedGraph);

describe("the shared test graphs", () => {
  it("include many lanes, merges and stored layouts", () => {
    expect(Math.max(...graphs.map((graph) => graph.expected.laneCount))).toBeGreaterThan(8);
    expect(graphs.some((graph) => graph.commits.some((c) => c.parentShas.length > 2))).toBe(true);
    expect(graphs.some((graph) => graph.frozen)).toBe(true);
  });

  it.each(graphs.map((graph) => [graph.name, graph] as const))("%s", (_, graph) => {
    const frozen = graph.frozen
      ? new Map(graph.frozen.map(({ sha, laneIdx, row }) => [sha, { laneIdx, row }]))
      : undefined;
    expect(layout({ commits: graph.commits, refs: graph.refs }, frozen)).toEqual(graph.expected);
  });
});
