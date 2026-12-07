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
 * `SplitOptions` plus the fold, which only `layoutSplitTree` (and the drag and its conformance runs) takes:
 * `layoutSplit`, `splitNeed` and `dropFits` throw on it.
 */
export interface FoldingSplitOptions<K> extends SplitOptions<K> {
  readonly fold?: SplitFold<K>;
}

/**
 * `layoutSplit` and the geometry of every split that has an `id` (a repeated id keeps the one laid out last: a split
 * under another, or a later one beside it): the box it divides, its axis and ratio in effect (after the floors), and its
 * divider, the gutter strip between its two sides. A split that lays out as master and stack is reported too, its
 * nested splits are not.
 *
 * With `fold`, a split that cannot keep its panes on their fold floors may fold: one side stays open and the other is
 * drawn as a spine (`spines`, `folds`); a folded split is not in `splits`, and a kept split's `needs` are the pair the
 * fold chose. Every split outside a master split then needs an `axis` (throws otherwise); a master split never folds.
 * Where nothing folds and no boundary moves, the panes and splits are those without the fold on the same
 * `options.floor`: with `fold`, a kept split's net is on where there is no `floor` (a ratio of 0.02 lays out at 20 px of
 * 1000 without the fold, 50 px with it). A spine has a segment per folded pane that shows (weight 1), at a content
 * position (`paintedSpines` gives where it is painted). `tilingDrag` takes the fold too and lays every tree of a drag
 * out here, and so do the conformance runs. See `SplitFold`.
 */
export function layoutSplitTree<K>(tree: Split<K> | null, area: Rect, options: FoldingSplitOptions<K> = {}): SplitLayout<K> {
  if (options.fold) return foldLayout(tree, area, options, options.fold);
  return { ...laySplitTree(tree, area, options), spines: new Map(), folds: [] };
}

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
