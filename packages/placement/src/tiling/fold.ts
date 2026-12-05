/**
 * Folding a split tree, as a host passes it: where a split cannot keep both sides on their floors, one side stays
 * open and the other is drawn as a spine, a thin strip on the edge where it sits. A tiling fold, not a stack's `fold`
 * form or `folded` flag, nor a docked item's short form. Types only.
 */
import type { Rect } from "../geometry";
import type { Axis, Side } from "../side";
import type { Split } from "./split";

/** Folding: where a split cannot keep both sides on their floors, one side stays open and the other is a spine. */
export interface SplitFold<K> {
  /**
   * A pane's whole fold floor along `axis`, measured at `split`, the nearest split above it that runs along `axis`
   * (null: none does, or the count starts at a split that measures nothing above it). A pane here is a `{ pane }` node
   * or a master split, which never folds and counts as one. The host's floor chain, its pins included, is its own:
   * placement takes the larger of it and 1 px, and nothing else.
   */
  readonly floor: (node: Split<K>, axis: Axis, split: Split<K> | null) => number;
  /** A spine's thickness across its split, px. */
  readonly spine: number;
  /** Panes to keep open first, in order: a folded split shows the side holding the first of them. */
  readonly order: readonly K[];
  /** The order a spine's pane to open is chosen by; default `order`. */
  readonly targetOrder?: readonly K[];
  /** What a pane counts when panes kept open are counted: 1, or 0 for a pane that shows nothing. Default 1. */
  readonly weight?: (pane: K) => 0 | 1;
  /**
   * A spine segment's least length along its rail, px. Absent or 0: a rail's segments share its box, however short.
   * Above 0, the floor used is the smaller of it and the rail box's length; where a rail's shortest segment would fall
   * under it, every segment on that rail is that floor long, 2 px apart, and the rail's content runs past its box
   * (`SplitFoldGeometry.railContentLength`; the host shows a part of it, `paintedSpines`). A fold on the rail whose
   * panes all show nothing takes one floor length and has no segment. The floor moves nothing but segments.
   */
  readonly segmentFloor?: number;
}

/** One folded split of a laid-out tree (`SplitLayout.folds`). */
export interface SplitFoldGeometry<K> {
  /** The folded split's `id`, if it has one. */
  readonly id: string | undefined;
  /** The folded split's axis: `"x"` folds sideways (spine left or right), `"y"` up or down. */
  readonly axis: Axis;
  /** The side that stays open. */
  readonly open: "a" | "b";
  /** The edge the spine sits on: where the folded side is. */
  readonly edge: Side;
  /** The split's box. */
  readonly rect: Rect;
  /**
   * The open side's box: the split's box less the spine and the split's gap; a fold whose spine joined an enclosing
   * fold's rail gives up nothing, so its open side is the split's whole box.
   */
  readonly openRect: Rect;
  /**
   * The spine: its part of the rail's content, the whole rail when the rail holds this fold alone. A content position:
   * placed from the rail box's top or left as if the content were not moved; it is where the spine is painted only
   * where the content fits the box (`railContentLength`) and the host's offset is 0, else see `paintedSpines`.
   */
  readonly spine: Rect;
  /** The whole rail's box, on `edge`, the spine's thickness across the split's axis: where its content is painted. */
  readonly rail: Rect;
  /**
   * The rail's content length along its edge: the box's length, unless a segment floor (`SplitFold.segmentFloor`)
   * lengthened it. The same on every fold of one rail. A host that moves the content by hand moves it by 0 to this
   * length less the box's.
   */
  readonly railContentLength: number;
  /**
   * The index in `folds` of the fold heading the rail this spine is drawn in: its own, or that of the enclosing fold on
   * the same edge whose rail it joined (a fold whose box starts where that fold's open side starts on the edge, and
   * spans the same length along it).
   */
  readonly railOf: number;
  /** The index in `folds` of the nearest enclosing fold; null for an outermost fold. */
  readonly parent: number | null;
  /** The panes the spine stands for, in reading order. */
  readonly panes: readonly K[];
  /** The pane to open the spine with: the first of `targetOrder` among those that show (weight 1), else the first that shows; null if none shows. */
  readonly target: K | null;
}
