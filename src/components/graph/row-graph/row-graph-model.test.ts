// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  parseConventionalSubject,
  relativeTime,
  dayLabelFor,
  buildRowItems,
  type RowItem,
  type CommitRowVM,
} from "./row-graph-model";
import type {
  GraphDataDTO,
  GraphCommitMetaDTO,
} from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

// A fixed "now" so relative/day labels are deterministic: 2026-07-10T12:00 local.
const NOW = new Date("2026-07-10T12:00:00").getTime();
const dayMs = 86_400_000;

function meta(partial: Partial<GraphCommitMetaDTO> & { sha: string }): GraphCommitMetaDTO {
  return {
    authorLogin: null,
    authorName: "Sean Wright",
    types: null,
    domains: null,
    explanation: null,
    subject: "chore: x",
    description: "",
    committedAt: NOW,
    ...partial,
  };
}

function dto(partial: Partial<GraphDataDTO>): GraphDataDTO {
  return {
    positions: [],
    edges: [],
    laneCount: 0,
    defaultBranchHeadSha: null,
    branches: [],
    tags: [],
    commitMeta: [],
    lastSyncedAt: null,
    aiExplanationsEnabled: false,
    ...partial,
  };
}

const commitVMs = (items: RowItem[]): CommitRowVM[] =>
  items.filter((i): i is { kind: "commit"; vm: CommitRowVM } => i.kind === "commit").map((i) => i.vm);

describe("parseConventionalSubject", () => {
  it("splits type, scope, and rest for a conventional subject", () => {
    expect(parseConventionalSubject("feat(24-10): oklch lane colors")).toEqual({
      typePrefix: "feat",
      scope: "(24-10)",
      rest: "oklch lane colors",
    });
  });

  it("handles a conventional subject without a scope", () => {
    expect(parseConventionalSubject("docs: update roadmap")).toEqual({
      typePrefix: "docs",
      scope: null,
      rest: "update roadmap",
    });
  });

  it("returns the whole subject as rest for a non-conventional subject", () => {
    expect(parseConventionalSubject("Merge PR #29 — GitGowen graph UI")).toEqual({
      typePrefix: null,
      scope: null,
      rest: "Merge PR #29 — GitGowen graph UI",
    });
  });

  it("never throws on non-string input", () => {
    // @ts-expect-error deliberate bad input
    expect(parseConventionalSubject(null)).toEqual({
      typePrefix: null,
      scope: null,
      rest: "",
    });
  });
});

describe("relativeTime", () => {
  it("formats minutes / hours / days compactly", () => {
    expect(relativeTime(NOW - 2 * 60_000, NOW)).toBe("2m");
    expect(relativeTime(NOW - 6 * 3_600_000, NOW)).toBe("6h");
    expect(relativeTime(NOW - 3 * dayMs, NOW)).toBe("3d");
  });

  it("returns empty string for a falsy epoch", () => {
    expect(relativeTime(0, NOW)).toBe("");
    expect(relativeTime(undefined, NOW)).toBe("");
  });
});

describe("dayLabelFor", () => {
  it("labels today and yesterday", () => {
    expect(dayLabelFor(NOW, NOW)).toBe("Today");
    expect(dayLabelFor(NOW - dayMs, NOW)).toBe("Yesterday");
  });

  it("labels older days with a locale date", () => {
    const older = NOW - 5 * dayMs;
    expect(dayLabelFor(older, NOW)).toBe(new Date(older).toLocaleDateString());
  });
});

describe("buildRowItems", () => {
  it("orders commits by ascending row and carries subject/desc/type/initials/chips", () => {
    const data = dto({
      positions: [
        { sha: "bbb", laneIdx: 1, row: 1, unreachable: false },
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
      ],
      branches: [
        { name: "main", headSha: "aaa", isDefault: true },
        { name: "feature/x", headSha: "bbb", isDefault: false },
      ],
      tags: [{ name: "v1.0", targetSha: "aaa" }],
      commitMeta: [
        meta({
          sha: "aaa",
          subject: "feat(24-11): row graph",
          description: "renders the gutter",
          types: '["feat"]',
          authorName: "Sean Wright",
          committedAt: NOW,
        }),
        meta({
          sha: "bbb",
          subject: "fix: bug",
          committedAt: NOW,
        }),
      ],
    });

    const items = buildRowItems(data, { showUnreachable: false, now: NOW });
    const vms = commitVMs(items);

    expect(vms.map((v) => v.sha)).toEqual(["aaa", "bbb"]);
    const a = vms[0];
    expect(a.typePrefix).toBe("feat");
    expect(a.scope).toBe("(24-11)");
    expect(a.rest).toBe("row graph");
    expect(a.description).toBe("renders the gutter");
    expect(a.primaryType).toBe("feat");
    expect(a.initials).toBe("SW");
    expect(a.relativeTime).toBe("now");
    // Branch chip (default HEAD) + tag chip anchored to aaa.
    expect(a.chips).toEqual([
      { kind: "branch", label: "main", isDefault: true },
      { kind: "tag", label: "v1.0" },
    ]);
    // Non-default branch chip anchored to bbb.
    expect(vms[1].chips).toEqual([
      { kind: "branch", label: "feature/x", isDefault: false },
    ]);
  });

  it("hides unreachable commits by default and reveals them when showUnreachable", () => {
    const data = dto({
      positions: [
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
        { sha: "ghost", laneIdx: 0, row: 1, unreachable: true },
      ],
      commitMeta: [
        meta({ sha: "aaa", committedAt: NOW }),
        meta({ sha: "ghost", committedAt: NOW }),
      ],
    });

    expect(commitVMs(buildRowItems(data, { showUnreachable: false, now: NOW })).map((v) => v.sha)).toEqual([
      "aaa",
    ]);
    const revealed = commitVMs(buildRowItems(data, { showUnreachable: true, now: NOW }));
    expect(revealed.map((v) => v.sha)).toEqual(["aaa", "ghost"]);
    expect(revealed[1].unreachable).toBe(true);
  });

  it("inserts a day separator when the day label changes between rows", () => {
    const data = dto({
      positions: [
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
        { sha: "bbb", laneIdx: 0, row: 1, unreachable: false },
      ],
      commitMeta: [
        meta({ sha: "aaa", committedAt: NOW }), // Today
        meta({ sha: "bbb", committedAt: NOW - 2 * dayMs }), // older
      ],
    });

    const items = buildRowItems(data, { showUnreachable: false, now: NOW });
    // commit(aaa), daysep, commit(bbb) — separator between the two days, none first.
    expect(items.map((i) => i.kind)).toEqual(["commit", "daysep", "commit"]);
    const sep = items[1];
    expect(sep.kind === "daysep" && sep.label).toBe(
      new Date(NOW - 2 * dayMs).toLocaleDateString()
    );
  });

  it("never throws when meta is missing (safe empties)", () => {
    const data = dto({
      positions: [{ sha: "aaa", laneIdx: 0, row: 0, unreachable: false }],
      commitMeta: [],
    });
    const vms = commitVMs(buildRowItems(data, { showUnreachable: false, now: NOW }));
    expect(vms[0].rest).toBe("");
    expect(vms[0].primaryType).toBeNull();
    expect(vms[0].initials).toBe("?");
    expect(vms[0].chips).toEqual([]);
  });
});
