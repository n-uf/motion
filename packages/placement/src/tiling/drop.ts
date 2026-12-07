/**
 * Each pane's least size, and the fit rule of two panes for a host that projects a drop's layout itself. A tiling
 * drag judges with `layOutChange` (./change.ts). See docs/placement.md, Entry: tiling.
 */
import { EPS, type Rect, type Size } from "../geometry";
import type { Side } from "../side";
import { refuseFold, type SplitOptions } from "./layout";

/**
 * A pane's least size: the width and height, px, under which the pane does not work. The host's fact about each pane
 * (its declared box, else its floor), read the same way by every rule that judges a drop. A value that is not finite
 * and above 0 counts as 0.
 */
export type LeastSize<K> = (pane: K) => Size;

/** The layout options a drop is judged under, and `min`: each pane's least size (`LeastSize`). */
export interface DropOptions<K> extends SplitOptions<K> {
  readonly min: LeastSize<K>;
}

/** A drop's verdict: `ok`, or not, with its `reason`. */
export interface DropVerdict {
  readonly ok: boolean;
  readonly reason?: string;
}

const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** `pane`'s least size as the rules read it: each dimension finite and above 0, else 0. @internal */
export const leastOf = <K>(min: LeastSize<K>, pane: K): Size => {
  const s = min(pane) as Size | undefined; // a host in plain JS may answer nothing
  return { width: px(s?.width), height: px(s?.height) };
};

/**
 * What `dropFits` reads: the `min` (as in `DropOptions`), the `side` of `at` the drop is on, for the reason, and under
 * a fold the panes the projected layout folds.
 */
export interface DropFitsOptions<K = unknown> {
  readonly min: LeastSize<K>;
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
 * `options` holds a `fold` key. `tilingDrag` judges every pane of the change instead (`TilingRefusal`'s `fit`).
 */
export function dropFits<K>(projected: ReadonlyMap<K, Rect>, dragged: K, at: K, area: Rect, options: DropFitsOptions<K>): DropVerdict {
  refuseFold(options, "dropFits");
  if (!(area.width > 0 && area.height > 0)) return { ok: true };
  const folded = options.folded;
  /** The least length `pane` misses in `r`, or null when it fits. */
  const misses = (pane: K, r: Rect | undefined): number | null => {
    const s = leastOf(options.min, pane);
    if (!r) return Math.max(s.width, s.height);
    if (r.width < s.width - EPS) return s.width;
    if (r.height < s.height - EPS) return s.height;
    return null;
  };
  const miss = misses(dragged, projected.get(dragged)) ?? (folded?.has(at) === true ? null : misses(at, projected.get(at)));
  return miss === null ? { ok: true } : { ok: false, reason: `${options.side} rejected: projected footprint of the two panes violates min ${miss}px` };
}
