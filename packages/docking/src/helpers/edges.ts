/** Edges: an edge's axis, whether it is a toolbar bar or a panel column, the cap on a side's columns, and its rail. */
import type { Rect } from "@n-uf/placement";
import { DEFAULT_RAIL_MAGNET, RAIL_STRIP_MIN, type AnchoredKeepClear, type DockEdge, type DockLayout, type DockRailLayout, type DockState, type Kind, type KeepClear, type Orient, type RailMode, type RailVisibility, type Side } from "../model";
import { zoneTakes } from "./zones";

/**
 * Whether a side's rail is drawn: it shows a tile or its » (every member in the », no tile beside it, still draws the
 * rail and its » key). The one reading of "a rail shows" for a host and every reader of the layout: `segments` alone is
 * empty while every member is in the ». A » is null or holds at least one item (placement never lays out an empty one),
 * so `menu !== null` is a non-empty »: a reader needs no check of its items of its own.
 */
export const railDrawn = (rail: DockRailLayout | null | undefined): rail is DockRailLayout => !!rail && (rail.segments.length > 0 || rail.menu !== null);

/** How the rails of `side` show their items (`DockState.railModes`, default `"titles"`); top and bottom have no rails. */
export const railModeOf = (state: DockState, side: Side): RailMode => (side === "left" || side === "right" ? (state.railModes?.[side] === "icons" ? "icons" : "titles") : "icons");

/** The axis an edge's stack runs along. */
export const axisOf = (side: Side): Orient => (side === "left" || side === "right" ? "column" : "row");

/** Whether a keep-clear entry is anchored to a region of the layout (`AnchoredKeepClear`), not a fixed rect. */
export const isAnchoredKeepClear = (c: KeepClear | AnchoredKeepClear): c is AnchoredKeepClear => "region" in c;

/**
 * The rects `who` keeps clear of in `layout`, the layout the reader names (the one on screen, or a drop's `after`):
 * the state's fixed rects (`DockState.keepClear`), then the anchored ones as `layout` resolved them
 * (`DockLayout.keepClear`). Floats keep clear of every entry; drop targets, slots and landings only of those for
 * `"all"` (the default), never of a floats-only one. Only for readers after `solve`: nothing that sizes the content
 * calls it.
 */
export const keepClearFor = (state: DockState, layout: Pick<DockLayout, "keepClear">, who: "floats" | "targets"): Rect[] => {
  const takes = (f: "all" | "floats" | undefined): boolean => who === "floats" || f !== "floats";
  const fixed = (state.keepClear ?? []).filter((c): c is KeepClear => !isAnchoredKeepClear(c) && takes(c.for)).map((c) => ({ x: c.x, y: c.y, width: c.width, height: c.height }));
  const anchored = (layout.keepClear ?? []).filter((c) => takes(c.for)).map((c) => ({ ...c.rect }));
  return anchored.length === 0 ? fixed : [...fixed, ...anchored];
};

/**
 * The side's rail where the state declares none (`DockState.rails[side]`): its outermost column that takes `kind` in its
 * start zone (not an icons-only edge), which shows as a rail once nothing in it sets its width. Undefined where the side
 * has a declared rail, or no such column.
 */
export function railColumnOf(state: DockState, side: "left" | "right", kind: Kind): DockEdge | undefined {
  if (state.rails?.[side]) return undefined;
  return state.edges
    .filter((e) => e.side === side && !e.compact && e.sideBar !== true && e.hidden !== true && zoneTakes(e, "start", kind))
    .reduce<DockEdge | undefined>((m, e) => (!m || e.ring < m.ring ? e : m), undefined);
}

/** A kind's rail drop policy with its defaults, or null where it has none or it is turned off (width 0, `"never"`). */
export function railPolicyOf(state: DockState, kind: Kind): { readonly railStripWidth: number | null; readonly railVisibility: RailVisibility; readonly magnet: number; readonly floatNearEdge: boolean } | null {
  const p = Object.hasOwn(state.railDrop ?? {}, kind) ? state.railDrop![kind] : undefined;
  if (!p) return null;
  const visibility: RailVisibility = p.railVisibility === "always" || p.railVisibility === "never" ? p.railVisibility : "whileDragging";
  const width = p.railStripWidth;
  if (visibility === "never" || (width !== undefined && !(Number.isFinite(width) && width > 0))) return null;
  return {
    railStripWidth: width === undefined ? null : Math.max(RAIL_STRIP_MIN, width),
    railVisibility: visibility,
    magnet: Number.isFinite(p.magnet) ? Math.max(0, p.magnet!) : DEFAULT_RAIL_MAGNET,
    floatNearEdge: p.floatNearEdge !== false,
  };
}

/**
 * A left or right toolbar bar outside the inset (`isSideBar` with `outsideInset`). It lies outermost on its side,
 * before the side's rail. A dynamic side bar (`sideBar: true`) sits outside the inset only while no non-outside-bar
 * visible edge (open or folded column, anchor) lies at a strictly smaller ring on its side, so seam and inner dynamic
 * bars are never hoisted past an outer column or rail.
 */
export function isOutsideSideBar(state: DockState, e: DockEdge): boolean {
  if (e.outsideInset !== true || !isSideBar(state, e)) return false;
  if (e.sideBar !== true) return true;
  return !state.edges.some(
    (o) =>
      o !== e &&
      o.side === e.side &&
      o.hidden !== true &&
      o.ring < e.ring &&
      !(o.outsideInset === true && isSideBar(state, o)),
  );
}

/**
 * Whether a left or right edge lays out outside `DockState.inset` (full height, no trailing gutter): a static
 * `outsideInset: true` edge (anchor or static side bar), or a dynamic `sideBar: true` edge that qualifies as
 * `isOutsideSideBar`.
 */
export const isOutsideInsetSide = (state: DockState, e: DockEdge): boolean =>
  e.outsideInset === true && (e.sideBar !== true || isOutsideSideBar(state, e));

/**
 * A left or right toolbar bar: a dynamic side bar (`sideBar: true`), or a static side edge told from a column edge by
 * its kinds (takes something and nothing the side's columns or rail take: `DockState.columns[side].accepts`,
 * `DockState.rails[side].accepts`; an anchor takes nothing). A dynamic column (`column: true`) is never a side bar.
 */
export function isSideBar(state: DockState, e: DockEdge): boolean {
  if ((e.side !== "left" && e.side !== "right") || e.column === true || e.accepts.length === 0) return false;
  if (e.sideBar === true) return true;
  const template = state.columns?.[e.side];
  const rail = state.rails?.[e.side];
  if (!template && !rail) return false;
  const panelKinds = [...(template?.accepts ?? []), ...(rail?.accepts ?? [])];
  return !e.accepts.some((k) => panelKinds.includes(k));
}

/** A left or right column: a side edge that takes something, not a compact rail and not a toolbar bar (`isSideBar`). */
export const isSideColumn = (state: DockState, e: DockEdge): boolean => (e.side === "left" || e.side === "right") && !e.compact && e.accepts.length > 0 && !isSideBar(state, e);

/**
 * The most columns a side may hold (`DockState.sideColumns`), the one reading every reader goes through: the target
 * rule, `mergeSideColumns`'s default and a host. `Infinity` for no cap (absent or `Infinity`); `"one"`: 1; a whole number
 * of 1 or more: itself; any other number rounded down, never below 1; not a number: 1. Never throws.
 */
export function sideColumnCap(state: Pick<DockState, "sideColumns">): number {
  return capOf(state.sideColumns);
}

/** A cap as `sideColumnCap` reads it, from the declared value (or `mergeSideColumns`'s `max`). */
export function capOf(v: unknown): number {
  if (v === undefined || v === Infinity) return Infinity;
  if (v === "one") return 1;
  if (typeof v !== "number" || Number.isNaN(v)) return 1;
  return Math.max(1, Math.floor(v));
}

/**
 * The columns `side` holds in `state` (`isSideColumn`): each edge holding an item, folded or not, closed ones included,
 * and each declared column edge (not a dynamic one, `column`), empty or not. Given the state with the dragged item
 * lifted, it is the count the cap weighs: a dynamic column the lift empties is gone from it.
 */
export function sideColumnCount(state: DockState, side: "left" | "right"): number {
  return state.edges.filter((e) => e.side === side && isSideColumn(state, e) && (e.items.length > 0 || e.column !== true)).length;
}

/** Whether `side` may gain a column: it holds fewer than its cap (`sideColumnCap`). */
export const columnRoom = (state: DockState, side: "left" | "right"): boolean => sideColumnCount(state, side) < sideColumnCap(state);

/**
 * An edge whose items keep their length and whose zones only align them: a top or bottom bar, a compact rail, a side
 * toolbar bar. A panel column, where growing cards fill the edge, is not one.
 */
export const keepsLengths = (state: DockState, e: DockEdge): boolean => e.compact === true || e.side === "top" || e.side === "bottom" || isSideBar(state, e);
