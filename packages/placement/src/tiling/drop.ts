/**
 * Whether a drop on a pane leaves room: the rule a host asks before it offers a side of a pane as a drop place. See
 * docs/placement.md, Entry: tiling.
 */
import { EPS, type Rect, type Size } from "../geometry";
import type { Side } from "../side";
import { layoutSplit, refuseFold, type SplitOptions } from "./layout";
import type { PaneRegion } from "./regions";
import { dropOnPane, panesOf, removePane, type Split } from "./split";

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
 * Whether dropping `dragged` on pane `at`'s `region` leaves both at least their least size wide and high.
 *
 * - The center is fine unless `dragged` is `at`, or `at` is not in the tree (nothing to swap with).
 * - A side needs, in the layout of the tree without `dragged` (so `at` is measured where it will be when `dragged` is
 *   lifted out), room for both panes on that side (`canSplitPane`); and in the layout of
 *   `dropOnPane(tree, dragged, at, region)` both `dragged` and `at` at least their least size (`dropFits`). That check
 *   is skipped when `area` has no width or no height. A pane that is not in the tree counts as one being added; an
 *   `at` that is not in it (or is `dragged`) has no place to split.
 */
export function canDropOnPane<K>(tree: Split<K> | null, dragged: K, at: K, region: PaneRegion, area: Rect, options: DropOptions<K>): DropVerdict {
  refuseFold(options, "canDropOnPane");
  if (region === "center") {
    if (dragged === at) return { ok: false, reason: "center swap blocked: a pane dropped on itself" };
    return panesOf(tree).includes(at) ? { ok: true } : { ok: false, reason: "center rejected: no pane to swap" };
  }
  const target = layoutSplit(removePane(tree, dragged), area, options).get(at);
  if (!target) return { ok: false, reason: `${region} rejected: no pane to split` };
  const room = canSplitPane(target, region, { at, dragged }, options);
  if (!room.ok) return room;
  return dropFits(layoutSplit(dropOnPane(tree, dragged, at, region), area, options), dragged, at, area, { min: options.min, side: region });
}

/** What `canSplitPane` reads: `min` (as in `DropOptions`) and the gutter's parts, `gap` and `handle`, px. */
export interface SplitRoomOptions<K> {
  readonly min: LeastSize<K>;
  readonly gap?: number;
  readonly handle?: number;
}

/**
 * The room rule: whether a pane of rect `target` (`panes.at`) can take `panes.dragged` on `side`, each at least its
 * least size. Along the split (width for left and right, height for top and bottom) the two need their least lengths
 * along it plus the gutter (`gap` plus `handle`), across it the larger of their least lengths across. The rect is the
 * pane's as the host measures it, where it will be when the dragged pane is lifted out. `canDropOnPane`'s first rule,
 * for a side. Reads no fold: throws when `options` holds a `fold` key. `tilingDrag` does not ask it: a drag's one
 * verdict on room is `fit`, on the change's own layout, where the other panes may give way.
 */
export function canSplitPane<K>(target: Rect, side: Side, panes: { readonly at: K; readonly dragged: K }, options: SplitRoomOptions<K>): DropVerdict {
  refuseFold(options, "canSplitPane");
  const a = leastOf(options.min, panes.at);
  const d = leastOf(options.min, panes.dragged);
  const gutter = px(options.gap) + px(options.handle);
  const horizontal = side === "left" || side === "right";
  const along = horizontal ? target.width : target.height;
  const across = horizontal ? target.height : target.width;
  const need = (horizontal ? a.width + d.width : a.height + d.height) + gutter;
  const crossNeed = horizontal ? Math.max(a.height, d.height) : Math.max(a.width, d.width);
  if (along < need) return { ok: false, reason: `${side} rejected: axis span ${along.toFixed(1)}px < min ${need.toFixed(1)}px (2 panes + gutter ${gutter}px)` };
  if (across < crossNeed) return { ok: false, reason: `${side} rejected: cross span ${across.toFixed(1)}px < min ${crossNeed.toFixed(1)}px` };
  return { ok: true };
}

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
 * `canDropOnPane`'s last rule. Reads no fold (a folding host passes the folded panes as `folded`): throws when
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
