/**
 * The shapes a tiling drag's two halves share: the host's tree as an adapter (`TilingTree`) with its stacks, parts and
 * subjects, a held place (`TilingHeld`) and the layout it gives (`TilingAfter`). The layout half (./drag) and the hit
 * half (./hit) both read them, so they live apart from either. Types only.
 * See docs/placement.md, Entry: tiling.
 */
import type { Rect } from "../geometry";
import type { Side } from "../side";
import type { SplitFoldGeometry } from "./fold";
import type { SplitGeometry } from "./layout";
import type { Split } from "./split";

/** A stack as the adapter reports it: its id, its members in order, and the member it is drawn as. */
export interface TilingStack<K> {
  readonly id: string;
  readonly members: readonly K[];
  readonly active: K;
}

/**
 * What a drag moves: one pane (a member of a stack is torn out of it), or a whole stack, every member as one. A stack
 * subject carries the stack as the adapter reported it at the lift (`stackOf`), so the changes that place it after its
 * release (`beside`, `join`) have its members.
 */
export type TilingSubject<K> = { readonly kind: "pane"; readonly pane: K } | { readonly kind: "stack"; readonly stack: TilingStack<K> };

/**
 * How a side drop sizes the split it makes. One kind today: the two panes take half each (the split `splitPane`
 * writes). A later rule may size the subject by its own length; it will be a new kind here, never an option.
 */
export type TilingSize = { readonly kind: "half" };

/**
 * A part of a pane that takes a join, as the adapter declares it on the pane's rect (`TilingTree.parts`): a title bar,
 * a tab strip. `slots`, when given, are rects within it; the slot under the pointer gives the join's index: slot `i`
 * stands before the `i`-th member of the pane's stack in the tree the part was declared on (the pane itself when it
 * is alone). Over the part but no slot, the join has no index (the adapter's default: last).
 */
export interface TilingPart {
  readonly key: string;
  readonly rect: Rect;
  readonly slots?: readonly Rect[];
}

/**
 * The host's tree, as a drag reads and changes it. Every function is pure: it never changes the tree it is given, and
 * returns a new tree (the same one when nothing changes, or `null` from `beside`, `swap` or `join` to withhold that
 * place as refused `"withheld"`). Returning `null` must be pure and room-free: depend only on the tree, subject and
 * target arguments, never on area, minimum sizes, layout rects, pointer state or time.
 *
 * Which tree each change takes, and why:
 * - `beside` and `join` take the **released** tree (`release`'s result): the subject leaves its old place first, so the
 *   place it lands in is measured, and changed, without it. A pane beside its own old sibling then lands as if it were
 *   new there, and a stack never holds the subject twice.
 * - `swap` takes the tree **with the subject still in it**: a swap exchanges two places, and the subject's old place is
 *   exactly where the partner goes. With the subject released there would be no old place to give the partner.
 */
export interface TilingTree<T, K> {
  /** The tree as panes divide the area: a `Split` of the drawn panes (a stack stands in it as its active member's key). */
  split(tree: T): Split<K> | null;
  /** The stack `pane` is a member of, or null; leave it out when the tree has no stacks. */
  stackOf?(tree: T, pane: K): TilingStack<K> | null;
  /** `tree` without the subject: a pane leaves its place (or its stack), a stack leaves with every member. */
  release(tree: T, subject: TilingSubject<K>): T;
  /** The released tree with the subject placed on `side` of the drawn pane `at`, sized by `size`, or `null` to withhold this place (`"withheld"`). */
  beside(released: T, subject: TilingSubject<K>, at: K, side: Side, size: TilingSize): T | null;
  /**
   * `tree` (the subject still in it) with the subject and the drawn pane `at` in each other's place, or `null` to
   * withhold this place (`"withheld"`).
   * - A pane subject and `at` each take the other's slot, in the split or in a stack. The swap moves `at` alone, never
   *   the stack it stands for: when `at` is a stack's drawn member, the subject takes its place in that stack (drawn,
   *   as `at` was) and the stack's other members stay; `at` goes to the subject's old slot (alone, or in the subject's
   *   stack, at its index, when the subject is a member torn out of one).
   * - A whole stack subject trades its drawn slot in the split with `at`'s; when `at` is a stack's drawn member, the
   *   two stacks trade places, each whole.
   */
  swap(tree: T, subject: TilingSubject<K>, at: K): T | null;
  /** The released tree with the subject joined to the drawn pane `at`'s stack (made one when `at` is alone), at `index` (default: last), or `null` to withhold this place (`"withheld"`). Leave it out when the tree has no stacks: every join is refused `"join"`. */
  join?(released: T, subject: TilingSubject<K>, at: K, index?: number): T | null;
  /** Commit-time reconciliation: part of every `after` but home's, so what a frame draws is what a release stores. Default: none. */
  normalize?(tree: T): T;
  /**
   * `tree` with the splits `ratios` names given those ratios: each key is a split node of `split(tree)` (the same
   * object), each value the share its first side takes, as `Split.ratio`. Nothing else changes. A change
   * (`layOutChange`) and an expand's exception (`layOutExpand`) write the ratios their panes give way to here, so
   * the tree committed draws what was judged. Only splits a ratio decides are named (no fixed length on either side, not a master split).
   */
  ratios(tree: T, ratios: ReadonlyMap<Split<K>, number>): T;
  /**
   * The parts of the drawn pane `pane` that take a join (a title bar, a tab strip), laid on `rect`, its rect in `tree`
   * laid out: declared geometry, with any size the host measured once at the lift (a tab's width, by member). Read once
   * per drag by `TilingDrag.hit`. Leave it out when no pane has one: a join is then never under the pointer.
   */
  parts?(tree: T, pane: K, rect: Rect): readonly TilingPart[];
}

/** A held place of a drag: where a release now lands. `at` is a pane drawn in the base (or, under a fold, one the base folds: refused `folded`). */
export type TilingHeld<K> =
  | { readonly kind: "home" }
  | { readonly kind: "swap"; readonly at: K }
  | { readonly kind: "beside"; readonly at: K; readonly side: Side }
  | { readonly kind: "join"; readonly at: K; readonly index?: number };

/**
 * Why a held place takes no release, as a code:
 * - `self`: the place is the subject's own (a swap or side of the subject itself, a swap with its own stack, a whole
 *   stack joined to itself);
 * - `still`: `at` is a still pane;
 * - `missing`: `at` is not a pane drawn in the base, nor one the base folds;
 * - `folded`: under a fold, `at` is a pane the base folds (a spine's, or one that shows nothing);
 * - `join`: the adapter has no `join`;
 * - `withheld`: the adapter returned `null` from `swap`, `beside` or `join` to withhold this place (keeping its zone on
 *   the hit map so hovering reports `read.refused`); evaluated strictly after `self`, `folded`, `missing`, `still` and
 *   `join`, and before `normalize` and `fit`;
 * - `fit`: the change would leave a pane smaller than what it is owed (`TilingFit`). The one verdict on room: there
 *   is no room rule on the target's rect, as the other panes give way first (`layOutChange`).
 */
export type TilingRefusal<K> = { readonly code: "self" | "still" | "missing" | "folded" | "join" | "withheld" } | TilingFit<K>;

/**
 * A pane a change leaves smaller than what it is owed, in the layout drawn after the change: its least size (the
 * options' `min`), or its size before the change where that is smaller. So a pane is never the reason for a refusal
 * unless the change makes it smaller than it is now, and under its least size.
 *
 * - `pane`: the pane, as it is drawn in the change (a stack's drawn key);
 * - `dimension`: `"width"` or `"height"`, width first where both fall short;
 * - `needs`: what the pane is owed in that dimension, px;
 * - `gets`: what the change's layout gives it there, px (0 for a subject a fold draws on a spine).
 *
 * Where several panes fall short, the one named is the subject first, then the pane at the target, then the first in
 * the order of the changed tree's split. Every pane drawn open is judged in both dimensions; a pane the change folds
 * onto a spine is not, except the subject, which must be drawn open. The same shape reports an expand's shortfall and
 * its refusal (`layOutExpand`).
 */
export interface TilingFit<K> {
  readonly code: "fit";
  readonly pane: K;
  readonly dimension: "width" | "height";
  readonly needs: number;
  readonly gets: number;
}

/**
 * A tree laid out: every pane drawn open and its rect, and the geometry of each split that has an id; under a fold
 * (`TilingDragOptions.fold`), each folded pane's spine segment, the folds, and the order the layout was made with.
 */
export interface TilingLaidOut<T, K> {
  readonly tree: T;
  /** Every pane drawn open, and its rect (`SplitLayout.panes`). */
  readonly layout: ReadonlyMap<K, Rect>;
  readonly splits: ReadonlyMap<string, SplitGeometry>;
  /** Each folded pane that shows, and its spine segment (`SplitLayout.spines`); empty without a fold. */
  readonly spines: ReadonlyMap<K, Rect>;
  /** The folded splits, outermost first (`SplitLayout.folds`); empty without a fold. */
  readonly folds: readonly SplitFoldGeometry<K>[];
  /**
   * The order this layout was made with: `layoutSplitTree(split(tree), area, { ...options, fold: { ...fold, order } })`
   * is this layout. The lift's is the host's `fold.order`; the base's the panes open at the lift (in the lift's order),
   * then the rest; a change's the subject, then the panes open at the lift, then the rest. Empty without a fold.
   */
  readonly order: readonly K[];
}

/** A pane a commit moves, from where it was drawn at the lift to where the commit puts it. */
export interface TilingMove<K> {
  readonly pane: K;
  readonly from: Rect;
  readonly to: Rect;
}

/** THE layout of a held place: what a release commits, and what a frame holding it draws. */
export interface TilingAfter<T, K> extends TilingLaidOut<T, K> {
  readonly held: TilingHeld<K>;
  /**
   * Why a release here commits nothing, or null. A refused place's tree and layout are the lift's (what its release
   * keeps), its landing null and nothing moved; a frame holding it draws rest (the base).
   */
  readonly refusal: TilingRefusal<K> | null;
  /** The subject's rect in `layout`: its own when it is drawn, else its stack's. Null when refused. */
  readonly landing: Rect | null;
  /** Every other pane drawn open here and at the lift whose rect differs from the lift's (the swap partner, the panes that give room), in `layout`'s order. */
  readonly moved: readonly TilingMove<K>[];
  /** Under a fold, the panes folded at the lift and drawn open here (the subject included), in `layout`'s order; else empty. */
  readonly opened: readonly K[];
  /** Under a fold, the panes drawn open at the lift and folded here, in the lift layout's order; else empty. */
  readonly closed: readonly K[];
}
