/** The shapes of a scrolling strip. Types only; see ./index. */
import type { PlacementSubject } from "../solver";

/** A column of a strip: its own width, and one pane, or several stacked as tabs with one drawn. */
export interface StripColumn<K> {
  /** Unique in its strip. */
  readonly id: string;
  /** Its width, px, whatever the area's: one that is not finite and above 0 counts as 0. */
  readonly width: number;
  /** At least one. */
  readonly panes: readonly K[];
  /** The pane drawn; default the first. */
  readonly active?: K;
}

/** Columns side by side, left to right, each as high as the area: their widths may run past it, and the host scrolls. */
export interface Strip<K> {
  readonly columns: readonly StripColumn<K>[];
}

/**
 * A place in a strip. `column` is a column's id: a swap trades places with it, an insert lands beside it, a join puts the
 * subject in its stack, last. `append` lands at the strip's end.
 */
export type StripPlace =
  | { readonly kind: "swap"; readonly column: string }
  | { readonly kind: "insert"; readonly column: string; readonly side: "left" | "right" }
  | { readonly kind: "join"; readonly column: string }
  | { readonly kind: "append" };

/** Why a place takes nothing: it is the subject's own column, or there is no such column. A strip refuses nothing for room. */
export interface StripRefusal {
  readonly code: "self" | "missing";
}

/** What `scrollingStrip` reads. */
export interface StripOptions<K> {
  /** Px between two columns. Default 0. */
  readonly gap?: number;
  /** Whether a drop may stack panes in one column: the lower half of a column's middle is then a join. Default false. */
  readonly stacks?: boolean;
  /** The width of a drop zone past the last column, px, where a pane lands at the strip's end; it fills what is left of the area where that is more. Default 0: none. */
  readonly append?: number;
  /** The width of the column a pane torn out of a stack gets. Default: the width of the column it leaves. */
  readonly width?: (pane: K) => number;
  /**
   * Whether the host takes a place: false withholds it (refused `"withheld"`, its zone stays on the map). It reads the
   * strip at the lift, the subject and the place, never a layout. Default: every place.
   */
  readonly allows?: (place: StripPlace, subject: PlacementSubject<K>, strip: Strip<K>) => boolean;
  /** A pane's key, in the arrangement and in the id of a column a drop creates; default `String`. Keys must be unique. */
  readonly key?: (pane: K) => string;
}
