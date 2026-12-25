/**
 * Each pane's least size, and the fit rule of two panes for a host that projects a drop's layout itself. A tiling
 * drag judges with `layOutChange` (./change.ts). See docs/placement.md, Entry: tiling.
 */
import { under, type Rect, type Size } from "../geometry";
import type { Side } from "../side";
import { leastSize, refuseFold, type LeastSize, type SplitOptions } from "./layout";

export { type LeastSize } from "./layout";

/** The layout options a drop is judged under, and `min`: each pane's least size (`LeastSize`). */
export interface DropOptions<K> extends SplitOptions<K> {
  readonly min: LeastSize<K>;
}

/** A drop's verdict: `ok`, or not, with its `reason`. */
export interface DropVerdict {
  readonly ok: boolean;
  readonly reason?: string;
}

/**
 * What `dropFits` reads: `min`, each pane's least size in the host's projected tree, the `side` of `at` the drop is on,
 * for the reason, and under a fold the panes the projected layout folds.
 */
export interface DropFitsOptions<K = unknown> {
  /**
   * Each pane's least size in the tree the host projected (`LeastSize` asked for that tree): `dropFits` lays out no
   * tree, so the host answers for its own projection.
   */
  readonly min: (pane: K) => Size;
  readonly side: Side;
  /**
   * The panes the projected layout folds (a folding layout's `folds`, their `panes`): a folded `at` is not judged, as
   * the drop may fold it. `dragged` is judged whatever this holds: it must be drawn open. Default: none.
   */
  readonly folded?: ReadonlySet<K>;
}

/**
 * The fit rule of two panes: in `projected`, the rect of every pane drawn open in the layout the drop makes (the
 * host's own projection of `dropOnPane`'s tree), whether `dragged` and `at` are both there and each at least its least
 * size wide and high, to within `EPS` (a floor of that size lands on it up to float error); an `at` in
 * `options.folded` is not judged. Fine when `area` has no width or no height (there is nothing to measure).
 * Reads no fold (a folding host passes the folded panes as `folded`): throws when
 * `options` holds a `fold` (`undefined` is none). `tilingDrag` judges every pane of the change instead (`TilingRefusal`'s `fit`).
 */
export function dropFits<K>(projected: ReadonlyMap<K, Rect>, dragged: K, at: K, area: Rect, options: DropFitsOptions<K>): DropVerdict {
  refuseFold(options, "dropFits");
  if (!(area.width > 0 && area.height > 0)) return { ok: true };
  const folded = options.folded;
  /** The least length `pane` misses in `r`, or null when it fits. */
  const misses = (pane: K, r: Rect | undefined): number | null => {
    const s = leastSize(options.min(pane));
    if (!r) return Math.max(s.width, s.height);
    if (under(r.width, s.width)) return s.width;
    if (under(r.height, s.height)) return s.height;
    return null;
  };
  const miss = misses(dragged, projected.get(dragged)) ?? (folded?.has(at) === true ? null : misses(at, projected.get(at)));
  return miss === null ? { ok: true } : { ok: false, reason: `${options.side} rejected: projected footprint of the two panes violates min ${miss}px` };
}
