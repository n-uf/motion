/**
 * `layoutSplitTree`: the split tree laid out, folding or not. One function lays the tree out, so what a host draws,
 * what a drag hits and what is judged to fit all come from it. See docs/placement.md, Entry: tiling.
 */
import type { Rect } from "../geometry";
import type { SplitFold } from "./fold";
import { foldLayout } from "./fold-plan";
import { laySplitTree, type SplitLayout, type SplitOptions } from "./layout";
import type { Split } from "./split";

/**
 * `SplitOptions` plus the fold, which only `layoutSplitTree` (and the drag and its conformance runs) takes: `splitNeed`,
 * `splitLeast` and `dropFits` answer for the tree unfolded, so they throw on a fold. `fold: undefined` is no fold.
 */
export interface FoldingSplitOptions<K> extends SplitOptions<K> {
  readonly fold?: SplitFold<K>;
}

/**
 * The rect of every pane of `tree` in `area`, and the geometry of every split that has an `id` (a repeated id keeps the
 * one laid out last: a split under another, or a later one beside it): the box it divides, its axis and ratio in effect
 * (after the floors), and its divider, the gutter strip between its two sides. A split that lays out as master and stack
 * is reported too, its nested splits are not.
 *
 * Each split's gutter is its gap (its own `gap`, else `options.gap`) plus `options.handle`. A split's `ratio` is clamped
 * to 0..1 (one that is not finite is 0.5), and the middle of the gutter sits at `extent * ratio`: the first side is
 * `extent * ratio` less half the gutter, the second starts half a gutter past it and is the rest less half the gutter. No
 * size is ever negative: a side too short for half the gutter is 0 along the axis, and the second side of a split with no
 * room may then start up to half a gutter past the rect's end. At ratio 0.5 both sides are equal: that is the gap rule,
 * for a split with no floors and no fixed length. `options.floor`, `fixed` and `fixedAcross` (see `SplitOptions`) read
 * the host's minimums and fixed lengths, and each split is then decided by `decideSplit`: with them every pane lies
 * inside the area, at every size (a split under its gutter lays both sides at no size, the second at its end). A negative
 * or non-finite `gap` or `handle` is 0. The area is taken as given: with a negative width or height every length along
 * that axis is 0 and a pane's size across it is copied as it is, so pass an area with no negative side.
 *
 * With `fold`, a split that cannot keep its panes on their fold floors may fold: one side stays open and the other is
 * drawn as a spine (`spines`, `folds`); a folded split is not in `splits`, and a kept split's `needs` are the pair the
 * fold chose. Every split outside a master split then needs an `axis` (throws otherwise); a master split never folds.
 * Where nothing folds and every side already has its fold floors, the panes and splits are those without the fold, to the
 * bit, `needs` aside: the net is `options.net` with a fold and without (a ratio of 0.02 lays out at 20 px of 1000 with no
 * `floor`, 50 px with `net: "always"`). A spine has a segment per folded pane that shows (weight 1), at a content
 * position (`paintedSpines` gives where it is painted). `tilingDrag` takes the fold too and lays every tree of a drag
 * out here, and so do the conformance runs. See `SplitFold`.
 */
export function layoutSplitTree<K>(tree: Split<K> | null, area: Rect, options: FoldingSplitOptions<K> = {}): SplitLayout<K> {
  if (options.fold) return foldLayout(tree, area, options, options.fold);
  return { ...laySplitTree(tree, area, options), spines: new Map(), folds: [] };
}

/**
 * The rects of the panes drawn open, alone.
 * @deprecated Use `layoutSplitTree(tree, area, options).panes`, which this is; the next release removes it.
 */
export const layoutSplit = <K>(tree: Split<K> | null, area: Rect, options: FoldingSplitOptions<K> = {}): Map<K, Rect> => layoutSplitTree(tree, area, options).panes;

/**
 * `layoutSplitTree`, and each split's ratio in effect into `ratios`, by node: every split the layout decides without a
 * fold; under a fold, every kept split as drawn (a folded split, and the splits under a master split, have none). With
 * `short`, each of those splits decided in a short room.
 * @internal
 */
export function layoutSplitTreeRatios<K>(
  tree: Split<K> | null,
  area: Rect,
  options: FoldingSplitOptions<K>,
  ratios: Map<Split<K>, number>,
  short: Set<Split<K>> | null = null,
): SplitLayout<K> {
  if (options.fold) return foldLayout(tree, area, options, options.fold, ratios, short);
  return { ...laySplitTree(tree, area, options, ratios, short), spines: new Map(), folds: [] };
}

/** The options with the fold's order set to `order`; the same options without a fold. @internal */
export const withOrder = <K>(options: FoldingSplitOptions<K>, order: readonly K[]): FoldingSplitOptions<K> =>
  options.fold ? { ...options, fold: { ...options.fold, order } } : options;
