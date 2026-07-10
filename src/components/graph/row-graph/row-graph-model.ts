/**
 * Pure, framework-free view-models for the GitGowen row-graph (24-11).
 *
 * This module maps the ownership-scoped `GraphDataDTO` into an ordered list of
 * render-ready row items — one per (reachable) commit, plus day separators. It is
 * intentionally React/Pixi/DOM-free so it unit-tests as plain functions (RESEARCH
 * Pitfall 5); the presentational components (Task 2) and the panel (Task 3)
 * consume these VMs without re-parsing subjects or re-deriving chips.
 *
 * Third-party GitHub text (subjects, descriptions, ref names, author names) is
 * only ever produced as plain strings here; ref-name chip labels pass through the
 * reused `sanitizeChipLabel` (control-char strip + length cap) for defense-in-depth
 * before any component renders them (T-24-11-02). No value is ever assigned to an
 * HTML sink — the components render every string as an escaped React text child.
 */

import { primaryType } from "@/components/graph/scene/badge-palette";
import { initialsFor } from "@/components/graph/scene/avatar-url";
import { sanitizeChipLabel } from "@/components/graph/scene/scene-math";
import type {
  GraphDataDTO,
  GraphCommitMetaDTO,
} from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

/** Parsed conventional-commit subject parts (never throws). */
export interface ConventionalSubject {
  /** e.g. `"feat"`, or `null` for a non-conventional subject. */
  typePrefix: string | null;
  /** e.g. `"(24-10)"` including parens, or `null` when absent. */
  scope: string | null;
  /** The human message after `type(scope): ` — the full subject when non-conventional. */
  rest: string;
}

/** A branch chip (lane-colored; the default-branch HEAD is styled distinctly). */
export interface BranchChipVM {
  kind: "branch";
  label: string;
  isDefault: boolean;
}

/** A tag chip (shape-distinct, muted family). */
export interface TagChipVM {
  kind: "tag";
  label: string;
}

export type ChipVM = BranchChipVM | TagChipVM;

/** Render-ready view-model for one commit row. */
export interface CommitRowVM {
  sha: string;
  /** Raw layout lane index (the geometry layer swaps it to a display lane). */
  laneIdx: number;
  unreachable: boolean;
  /** Conventional-subject parts for the message column. */
  typePrefix: string | null;
  scope: string | null;
  rest: string;
  /** Grayed body-line description (from the DTO). */
  description: string;
  /** Inline classification badge type (via `primaryType`), or null. */
  primaryType: string | null;
  authorName: string;
  authorLogin: string | null;
  /** Bounded author initials for the gutter dot + meta avatar. */
  initials: string;
  committedAt: number;
  /** Compact relative time for the meta column. */
  relativeTime: string;
  /** Branch + tag chips anchored to this commit. */
  chips: ChipVM[];
}

/** One item in the ordered row list: a day separator or a commit row. */
export type RowItem =
  | { kind: "daysep"; label: string }
  | { kind: "commit"; vm: CommitRowVM };

/** Options for {@link buildRowItems}. */
export interface BuildRowItemsOptions {
  /** D-08: include unreachable (rewritten-history) commits as ghosted rows. */
  showUnreachable: boolean;
  /** Injectable clock for deterministic relative/day labels under test. */
  now?: number;
}

const CONVENTIONAL_RE = /^([a-z]+)(\([^)]*\))?!?:\s*(.*)$/i;

/**
 * Split a conventional-commit subject into `{ typePrefix, scope, rest }`.
 * A non-conventional subject returns `{ typePrefix: null, scope: null, rest }`.
 * Never throws (coerces non-string input to an empty rest).
 */
export function parseConventionalSubject(subject: string): ConventionalSubject {
  if (typeof subject !== "string") {
    return { typePrefix: null, scope: null, rest: "" };
  }
  const m = CONVENTIONAL_RE.exec(subject.trim());
  if (!m) return { typePrefix: null, scope: null, rest: subject };
  return {
    typePrefix: m[1],
    scope: m[2] ?? null,
    rest: m[3] ?? "",
  };
}

/**
 * Compact relative time: `"2m"`, `"6h"`, `"3d"`, else a locale date. Ported from
 * the CommitGraphPanel helper; `now` is injectable for deterministic tests.
 * Returns `""` for a falsy/invalid epoch.
 */
export function relativeTime(epochMs: number | undefined, now = Date.now()): string {
  if (!epochMs || Number.isNaN(epochMs)) return "";
  const diff = now - epochMs;
  const sec = Math.round(diff / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);
  if (sec < 60) return "now";
  if (min < 60) return `${min}m`;
  if (hr < 24) return `${hr}h`;
  if (day < 30) return `${day}d`;
  return new Date(epochMs).toLocaleDateString();
}

const MS_PER_DAY = 86_400_000;

/** Midnight (local) epoch ms for a given instant. */
function startOfDay(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Day-group label for a commit: `"Today"`, `"Yesterday"`, else a locale date.
 * `now` is injectable so the boundary is deterministic under test.
 */
export function dayLabelFor(epochMs: number, now = Date.now()): string {
  if (!epochMs || Number.isNaN(epochMs)) return "";
  const dayDiff = Math.round((startOfDay(now) - startOfDay(epochMs)) / MS_PER_DAY);
  if (dayDiff <= 0) return "Today";
  if (dayDiff === 1) return "Yesterday";
  return new Date(epochMs).toLocaleDateString();
}

/**
 * Build the ordered row list from the DTO. Commits are filtered by reachability
 * (unless `showUnreachable`), sorted ascending by layout `row`, and mapped to
 * render-ready VMs. A day separator is inserted whenever the day label changes
 * between consecutive commit rows. Never throws on missing meta — every field
 * defaults to a safe empty.
 */
export function buildRowItems(
  data: GraphDataDTO,
  { showUnreachable, now = Date.now() }: BuildRowItemsOptions
): RowItem[] {
  // sha → per-commit decoration metadata.
  const metaBySha = new Map<string, GraphCommitMetaDTO>();
  for (const m of data.commitMeta) metaBySha.set(m.sha, m);

  // sha → branch/tag chips anchored to that commit.
  const chipsBySha = new Map<string, ChipVM[]>();
  for (const b of data.branches) {
    const list = chipsBySha.get(b.headSha) ?? [];
    list.push({
      kind: "branch",
      label: sanitizeChipLabel(b.name),
      isDefault: b.isDefault,
    });
    chipsBySha.set(b.headSha, list);
  }
  for (const t of data.tags) {
    const list = chipsBySha.get(t.targetSha) ?? [];
    list.push({ kind: "tag", label: sanitizeChipLabel(t.name) });
    chipsBySha.set(t.targetSha, list);
  }

  const commits = data.positions
    .filter((p) => showUnreachable || !p.unreachable)
    .slice()
    .sort((a, b) => a.row - b.row);

  const items: RowItem[] = [];
  let prevDayLabel: string | null = null;

  for (const pos of commits) {
    const meta = metaBySha.get(pos.sha);
    const committedAt = meta?.committedAt ?? 0;
    const dayLabel = dayLabelFor(committedAt, now);

    // Insert a separator when the day changes between consecutive commit rows.
    if (prevDayLabel !== null && dayLabel !== prevDayLabel) {
      items.push({ kind: "daysep", label: dayLabel });
    }
    prevDayLabel = dayLabel;

    const subject = parseConventionalSubject(meta?.subject ?? "");
    const vm: CommitRowVM = {
      sha: pos.sha,
      laneIdx: pos.laneIdx,
      unreachable: pos.unreachable,
      typePrefix: subject.typePrefix,
      scope: subject.scope,
      rest: subject.rest,
      description: meta?.description ?? "",
      primaryType: primaryType(meta?.types ?? ""),
      authorName: meta?.authorName ?? "",
      authorLogin: meta?.authorLogin ?? null,
      initials: initialsFor(meta?.authorName ?? ""),
      committedAt,
      relativeTime: relativeTime(committedAt, now),
      chips: chipsBySha.get(pos.sha) ?? [],
    };
    items.push({ kind: "commit", vm });
  }

  return items;
}
