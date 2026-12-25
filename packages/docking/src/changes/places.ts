/** Where a change puts an item: a gap of an edge, a new column or side bar, a side's rail, or a float. */
import type { Rect } from "@n-uf/placement";
import type { FloatAnchorAt, Zone } from "../model";

/**
 * Where a docked item goes: before the `at`-th item of `zone` (default the item's own zone) in `edge`, keeping `space`
 * px free on its zone's open side (`DockItem.space`; absent or 0: none). Docked into the room a placed neighbor keeps,
 * it consumes that room: the neighbor keeps what is left and moves only by what the room lacks. (While the edge has
 * spare length to give every room; a squeezed edge shares its spare out, and its items may shift by a few px.)
 */
export interface DockPlace {
  readonly kind?: "gap";
  readonly edge: string;
  readonly zone?: Zone;
  readonly at: number;
  readonly space?: number;
}
/** A new column on `side` at `ring` (the edges at that ring and inward move in one); `Infinity` is the side's inner end. */
export interface ColumnPlace {
  readonly kind: "column";
  readonly side: "left" | "right";
  readonly ring: number;
}
/** A new dynamic vertical side toolbar bar on `side` at `ring`; `Infinity` is the side's inner end. */
export interface SideBarPlace {
  readonly kind: "sideBar";
  readonly side: "left" | "right";
  readonly ring: number;
  readonly zone?: Zone;
  readonly space?: number;
}
/** Docked folded: a new column at `ring` holding the item folded by hand, so it shows in the side's rail. */
export interface RailPlace {
  readonly kind: "rail";
  readonly side: "left" | "right";
  readonly ring: number;
}
/** Floating at `rect` (or, with none, at its last size anchored to the content). */
export interface FloatPlace {
  readonly kind: "float";
  readonly rect?: Rect;
  /** Following the content (only its size counts then), at an anchor's name or `{ at, dx?, dy? }`. */
  readonly anchor?: FloatAnchorAt;
  /** With `rect` and no anchor: it lies there over what it covers, only kept inside the stage (`DockFloat.stays`). */
  readonly stays?: true;
}
export type Place = DockPlace | ColumnPlace | SideBarPlace | RailPlace | FloatPlace;
