/**
 * Folding a split tree, as a host passes it: where a split cannot keep both sides on their floors, one side stays
 * open and the other is drawn as a spine, a thin strip on the edge where it sits. A tiling fold, not a stack's `fold`
 * form or `folded` flag, nor a docked item's short form. Types only.
 */
import type { Axis } from "../side";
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
}
