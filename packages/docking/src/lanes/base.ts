/** What the lanes of one drag are built from: raw spots before their stretches are cut, the drag's base, and small rect readings. */
import { EPS, rect, type Axis, type Rect } from "@n-uf/placement";
import { len, lo } from "../aim";
import type { Grab } from "../grab";
import type { DockLayout } from "../model";
import type { ColumnLine, DockDrop, DockRefusal } from "../targets";
import type { DockLane, DockRegions, LaneSlide } from "./types";

/** The grain of a sliding spot's free start, px: whole pixels (`LaneSlide.step`). */
export const STEP = 1;
export const mid = (r: Rect, axis: Axis): number => lo(r, axis) + len(r, axis) / 2;
export const hull = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return rect(x, y, Math.max(a.x + a.width, b.x + b.width) - x, Math.max(a.y + a.height, b.y + b.height) - y);
};
export const nonNeg = (v: number | undefined): number => (Number.isFinite(v) && v! > 0 ? v! : 0);
export const sameRect = (a: Rect, b: Rect): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) < 0.5;
export const ORIGIN = { x: 0, y: 0 };
/** A rect spanning `[a, b]` along `axis` and `r` across it. */
export const along = (r: Rect, axis: Axis, a: number, b: number): Rect => (axis === "x" ? rect(a, r.y, b - a, r.height) : rect(r.x, a, r.width, b - a));
export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;

/** A spot of a lane before its stretch is known. */
export interface Raw {
  readonly lane: string;
  readonly edge: string | null;
  readonly axis: Axis;
  readonly id: string;
  readonly before: string;
  readonly next: string;
  readonly landing: Rect;
  readonly layout: DockLayout;
  readonly target: DockDrop;
  readonly hit: Rect;
  readonly home?: true;
  readonly pitched?: true;
  /** A sliding spot's range, with its landings at either end (what the cuts beside it read). */
  readonly slide?: LaneSlide & { readonly first: Rect; readonly last: Rect };
  /** A rail drop strip's spot (`DockState.railDrop`): its lane is the strip at the window's side, nothing more. */
  readonly strip?: true;
  /** The line a new column's spot lies on, as the generation says (`EdgeSpec.beside`). */
  readonly line?: ColumnLine;
  /** A virtual side-bar boundary lane (`sideBarLine`): its side, adjacent column id (or null), and full bar rect. */
  readonly sideBar?: { readonly side: "left" | "right"; readonly column: string | null; readonly rect: Rect; readonly gap: number; readonly homeEdge?: string };
}

/** What one state, item and options give, before any spot is held (internal to the package). */
export interface Base {
  readonly raws: ReadonlyMap<string, readonly Raw[]>;
  readonly lanes: readonly DockLane[];
  readonly seen: DockLayout;
  readonly refusals: readonly DockRefusal[];
  readonly regions: Omit<DockRegions, "lanes">;
  /** The lanes cut by halves of the items drawn (panel columns). */
  readonly halves: ReadonlySet<string>;
  /** `options.grab` as the one function (`grabOf`): where the pointer holds the item in each form it is laid in. */
  readonly grab: Grab;
  /** Where the pointer holds the item along a raw spot's lane, px into its first landing (`end` false) or its last. */
  readonly held: Held;
  readonly marking: Marking;
}

/** Where the pointer holds the item along a raw spot's lane, px into its first or last landing (`aimCut`'s `heldA`/`heldB`). */
export type Held = (r: Raw, end: boolean) => number;

/** What a lane's marks read beyond its spots. */
export interface Marking {
  /** The pitch of a bar's or a toolbar rail's free-stretch spots (0: none). */
  readonly pitch: number;
  /** The edge's own gap between items, px: room no larger than it between two items is none (they touch). */
  readonly gap: (edge: string) => number;
  /**
   * The edges drawn in `over` standing across `edge`'s axis that take the held item (it has a lane there), their rects:
   * the ones an empty `edge`'s lane gives way to. A drawn edge that refuses the item leaves the corner to `edge`.
   */
  readonly crossing: (edge: string, over: DockLayout) => readonly Rect[];
}
