"use client";

import { cn } from "@/lib/utils";
import { badgeColorForType } from "@/components/graph/scene/badge-palette";
import { hexColor } from "./RowGraphGutter";
import { ROW_HEIGHT } from "./row-graph-geometry";
import type { ChipVM, CommitRowVM } from "./row-graph-model";

/**
 * A single commit row (24-11): the 4-column grid from the approved mockup —
 * right-aligned branch/tag chips, an empty spacer under the gutter overlay, the
 * message (bold subject + muted scope + grayed description), and the meta column
 * (theme-INDEPENDENT type badge, avatar initials, relative time).
 *
 * Every third-party string (subject, scope, description, ref names, initials)
 * renders as an escaped React text child — no raw-HTML injection sink anywhere
 * (T-24-11-01). Colors use the app's CSS tokens;
 * the branch-chip lane tint is passed in (`laneColor`) so it re-tints with the
 * gutter, while the badge color is the fixed, theme-independent palette (D-13).
 */

export interface CommitRowProps {
  vm: CommitRowVM;
  /** Display-lane color (`#rrggbb`) for this row's branch chips. */
  laneColor: string;
  /** Shared grid template so rows align with the sticky column header. */
  gridTemplate: string;
  /** True when this row is the `?c=`-selected commit (highlight + aria-current). */
  isActive?: boolean;
  /** Row select (24-12): click / Enter / Space → open the detail drawer at this sha. */
  onSelect?: (sha: string) => void;
}

function ChipTag({ chip, laneColor }: { chip: ChipVM; laneColor: string }) {
  if (chip.kind === "tag") {
    // Tag chips are SHAPE-distinct first (GRAPH-07 / D-14): an asymmetric,
    // notched radius + muted family — never distinguished by color alone.
    return (
      <span
        data-chip="tag"
        title={chip.label}
        className="inline-flex max-w-[132px] items-center gap-1 overflow-hidden text-ellipsis whitespace-nowrap border border-border bg-muted px-2 py-1 text-[10.5px] font-semibold text-muted-foreground"
        style={{ borderRadius: "2px 6px 6px 2px" }}
      >
        {chip.label}
      </span>
    );
  }
  // Branch chips: lane-colored. The default-branch HEAD is filled (styled
  // distinctly, GRAPH-06); other branches are outlined in the lane color.
  const isHead = chip.isDefault;
  return (
    <span
      data-chip="branch"
      data-default={chip.isDefault ? "true" : undefined}
      title={chip.label}
      className="inline-flex max-w-[132px] items-center gap-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-md border px-2 py-1 text-[10.5px] font-semibold"
      style={
        isHead
          ? { background: laneColor, color: "var(--background)", borderColor: laneColor }
          : { color: laneColor, borderColor: laneColor, backgroundColor: "transparent" }
      }
    >
      {chip.label}
    </span>
  );
}

export function CommitRow({
  vm,
  laneColor,
  gridTemplate,
  isActive = false,
  onSelect,
}: CommitRowProps) {
  const badgeHex = vm.primaryType ? hexColor(badgeColorForType(vm.primaryType)) : null;

  const select = () => onSelect?.(vm.sha);
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Enter / Space activate the row (DRAWER-06 keyboard parity with a button).
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select();
    }
  };

  return (
    <div
      data-sha={vm.sha}
      data-unreachable={vm.unreachable ? "true" : undefined}
      data-active={isActive ? "true" : undefined}
      role="button"
      tabIndex={0}
      aria-current={isActive ? "true" : undefined}
      onClick={select}
      onKeyDown={onKeyDown}
      className={cn(
        "grid cursor-pointer items-center border-b border-border/40 text-sm outline-none transition-colors",
        "hover:bg-[var(--background-hover,rgba(127,127,127,0.06))]",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        isActive && "bg-[color-mix(in_oklab,var(--primary)_14%,transparent)]",
        vm.unreachable && "opacity-40"
      )}
      style={{ gridTemplateColumns: gridTemplate, height: ROW_HEIGHT }}
    >
      {/* Col 1: branch/tag chips, right-aligned. */}
      <div className="flex justify-end gap-1.5 overflow-hidden pr-3">
        {vm.chips.map((chip, i) => (
          <ChipTag key={`${chip.kind}-${i}`} chip={chip} laneColor={laneColor} />
        ))}
      </div>

      {/* Col 2: empty spacer beneath the absolute SVG gutter overlay. */}
      <div aria-hidden="true" />

      {/* Col 3: message — bold subject + muted scope + grayed description. */}
      <div className="flex min-w-0 items-baseline gap-2 overflow-hidden pl-2">
        <span className="truncate font-medium text-foreground">
          {vm.typePrefix ? (
            <>
              {vm.typePrefix}
              {vm.scope ? (
                <span className="font-normal text-muted-foreground">{vm.scope}</span>
              ) : null}
              {": "}
              {vm.rest}
            </>
          ) : (
            vm.rest
          )}
        </span>
        {vm.description ? (
          <span className="truncate text-xs text-muted-foreground/70">
            {vm.description}
          </span>
        ) : null}
      </div>

      {/* Col 4: meta — type badge (theme-independent), avatar initials, time. */}
      <div className="flex items-center gap-3 whitespace-nowrap pl-3 pr-1">
        {badgeHex ? (
          <span
            data-badge={vm.primaryType ?? undefined}
            className="rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-wider"
            style={{ color: badgeHex, borderColor: badgeHex, backgroundColor: "transparent" }}
          >
            {vm.primaryType}
          </span>
        ) : null}
        <span
          className="grid size-5 place-items-center rounded-full font-mono text-[8px] font-bold"
          style={{ background: laneColor, color: "var(--background)" }}
        >
          {vm.initials}
        </span>
        <span className="w-14 text-right font-mono text-[11px] text-muted-foreground/70">
          {vm.relativeTime}
        </span>
      </div>
    </div>
  );
}
