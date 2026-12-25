/** What a tiling drag reads: the host's adapter, the stage and the layout options. Types only; see ./drag. */
import type { Rect } from "../geometry";
import type { DropOptions, LeastSize } from "./drop";
import type { RailOffset } from "./painted";
import type { FoldingSplitOptions } from "./tree-layout";
import type { TilingTree } from "./tree";

/**
 * What `tilingDrag` reads: the adapter, the stage, and the layout options (`SplitOptions` plus `min`, each pane's least
 * width and height, and `fold`, as `layoutSplitTree` takes it). `fold.order` is the lift's order: the drag derives the
 * base's and each change's from it. The options object is never changed: a change's owed floors are its own.
 */
export interface TilingDragOptions<T, K> extends DropOptions<K>, FoldingSplitOptions<K> {
  readonly min: LeastSize<K>;
  readonly ops: TilingTree<T, K>;
  /** The stage the tree is laid out in, px. */
  readonly area: Rect;
  /** Panes that take no drop (a swap, a side or a join on one is refused `"still"`). Default: none. */
  readonly still?: (pane: K) => boolean;
  /**
   * Under a fold whose rails' content runs past their boxes (`SplitFold.segmentFloor`), how far the host has moved each
   * rail of the frame it draws (`RailOffset`): asked with the folds of the frame drawn for the hold being read (the
   * lift on the lift basis; on the base basis the base with nothing held, the lift at home, `after(held)` for a place),
   * the fold heading the rail and its index in that frame's `folds`. The index is that frame's own, so a host whose
   * frames differ keys each rail by the fold's `id` (the folded split's own `id`); a fold with no `id` has no key that
   * stays the same across frames. Read at every hit read
   * (`hit.read`, `hit.foldedAt`), never kept: an offset change, and every change of the frame drawn, is a reason to read
   * again. Pass the hold whose frame is painted: a read between a hold change and its paint asks for rails not drawn
   * yet. Not clamped; a value that is not a finite number reads 0. Default: 0 everywhere.
   */
  readonly railOffset?: RailOffset<K>;
}
