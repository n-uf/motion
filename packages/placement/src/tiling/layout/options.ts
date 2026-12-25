/**
 * What a split tree's layout reads of its host and reports (`SplitOptions`, `SplitGeometry`, `SplitLayout`), and how each
 * answer is read: a least size and a cap asked once per tree, a length that counts, whether the net is on. Internal
 * beside the types ./index re-exports.
 */
import type { Rect, Size } from "../../geometry";
import type { Axis } from "../../side";
import type { SplitFoldGeometry } from "../fold";
import type { TileOptions } from "../order";
import type { Split } from "../split";
import type { FixedLength, SplitStep } from "../split-decision";

/** A px option: a finite number, never below 0 (anything else is 0). */
export const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** A usable length: finite and above 0. */
export const usable = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;

/**
 * A node's own least length along a split. `net` (default true): where neither side of a split says false, each side
 * needs at least 5 % of the extent less half the gutter where a ratio decides the split, which is the 0.05..0.95 bound
 * while the needs fit. A false here wins over `SplitOptions.net`.
 */
export interface MinLength {
  readonly min: number;
  readonly net?: boolean;
}

/**
 * What a split tree's layout reads of its host. Each split is decided by `decideSplit` from its two sides' needs
 * (`splitNeed` and `SplitGeometry.needs`), fixed lengths and nets; see docs/placement.md, Entry: tiling.
 *
 * - `fixed(child, axis)`: a direct child's fixed length along its split, asked once per child and axis. A kept
 *   length (`keep`) is exact: cut only by its box (the extent less the gutter), it decides over a length that is not
 *   kept, and it is its pane's need; two kept lengths keep their own and the room left stays empty, the second cut at
 *   the split's end. Else the first side with a usable length (above 0, finite; an unusable first lets the second
 *   decide) takes it held between the two needs: no shorter than its own need, no longer than the extent less the
 *   gutter and its sibling's least size (`min`; its need without one); where the needs don't fit, a short room, the
 *   ratio decides between them and the length claims nothing. A pane's need is the host's floor, so a host that wants
 *   a length under that floor honoured gives the pane a floor no larger than the length; a split node's need is its
 *   panes' need. A split a fixed length decides has no divider; outside a short room its stored ratio is never read.
 * - `fixedAcross(child, axis)`: the child's fixed length across the split; the child takes it, when positive, finite
 *   and shorter than the cross extent, from the start of the cross axis instead of the whole cross extent; a longer
 *   one takes the cross extent. It never enters a need.
 * - `floor(child, axis, split)`: a node's own least length along `axis`, asked at most once per node, axis and
 *   measuring split in a layout. `split` is the nearest split above `child` that runs along `axis`, which may be its
 *   parent or a split above a split across; where no split above a node runs along `axis`, it is not asked and its
 *   own floor is 0. A side's need is its own floor, or its kept length, or for a nested split with an axis the larger
 *   of its own floor and its sides' needs (along: both and the gutter, and where a ratio decides it with its net on,
 *   room for the net's 5 % as well; across: the larger). Each side lands at its
 *   need where the split's needs fit its extent; where they don't (a short room), the ratio decides between what each
 *   need leaves the other: no side over its need. A master
 *   split and a split with no axis report their own floor only. With no `floor` there are no needs, and a split with
 *   no fixed length keeps the gap rule (`layoutSplitTree`). `giveWay` is the other policy of the same minimum: it floats
 *   the newest pane instead of squeezing the ratio, and a host chooses one for a pane.
 */
export interface SplitOptions<K> extends TileOptions {
  readonly fixed?: (child: Split<K>, axis: Axis) => FixedLength | undefined;
  readonly fixedAcross?: (child: Split<K>, axis: Axis) => number | undefined;
  readonly floor?: (child: Split<K>, axis: Axis, split: Split<K>) => MinLength;
  /**
   * Where the 5 % net applies, folding or not:
   * - `"floors"` (default): where `floor` is given and neither side's says `net: false`;
   * - `"always"`: also where there is no `floor`;
   * - `"off"`: nowhere, whatever `floor` says.
   */
  readonly net?: "floors" | "always" | "off";
  /**
   * Each pane's least size (`LeastSize`), read where a fixed length that is not kept decides a split (the length is
   * honoured only after its sibling has its least size, `SplitSide.least`) and as a lower bound on `max`. A side's
   * least size along its split is its pane's (capped at the pane's own fixed length that is not kept), its kept
   * length, or for a nested split its sides' along it and the gutter, the largest of theirs across it; a master split
   * and a split with no axis have none beyond their need. Never under a side's need. Left out, no least size is known:
   * a fixed length is held between the needs alone.
   */
  readonly min?: LeastSize<K>;
  /**
   * Each pane's upper cap (`MaxSize`), asked once per pane per laid-out tree.
   * Propagates through nested splits (sum + gutter along the axis; `Math.max` across the axis),
   * never overrides `min`, floors or pins, and routes surplus to uncapped siblings.
   */
  readonly max?: MaxSize<K>;
}

/**
 * A pane's maximum size along splits: optional width and height caps, px.
 * Asked for the tree being laid out (`tree`), each pane once per tree within one call.
 * Per dimension, a finite number above 0 is a cap; `undefined`, `0`, negative numbers, `NaN`, and `±Infinity`
 * mean uncapped (`Infinity`).
 */
export type MaxSize<K> = (pane: K, tree: Split<K>) => Partial<Size> | undefined;

/**
 * A pane's least size: the width and height, px, under which the pane does not work. The host's fact about each pane
 * (its declared box, else its floor), read the same way by every rule that judges a drop and by the layout where a
 * pin decides a split. A value that is not finite and above 0 counts as 0.
 *
 * `min` is asked for the tree being laid out (`tree`: the split tree a layout, a change or an expand lays out, its
 * root), each pane once per tree within one call. A pane is owed its least size in that tree, or its size before the
 * change where that is smaller. A host whose least sizes do not depend on place ignores `tree`.
 */
export type LeastSize<K> = (pane: K, tree: Split<K>) => Size;

/** A `LeastSize` asked once per pane and tree: each tree's answers kept while the tree lives. @internal */
export type AskedOnce<K> = LeastSize<K> & { readonly [ONCE]: true };

const ONCE: unique symbol = Symbol("asked once");

/** `min`, asked each pane once per tree (a `min` already asked once is returned as it is). @internal */
export function askOnce<K>(min: LeastSize<K>): AskedOnce<K> {
  if ((min as Partial<AskedOnce<K>>)[ONCE]) return min as AskedOnce<K>;
  const asked = new WeakMap<Split<K>, Map<K, Size>>();
  const once = (pane: K, tree: Split<K>): Size => {
    let byPane = asked.get(tree);
    if (!byPane) asked.set(tree, (byPane = new Map<K, Size>()));
    let size = byPane.get(pane);
    if (size === undefined) byPane.set(pane, (size = min(pane, tree)));
    return size;
  };
  return Object.assign(once, { [ONCE]: true as const });
}

/** A `MaxSize` asked once per pane and tree: each tree's answers kept while the tree lives. @internal */
export type AskedOnceMax<K> = MaxSize<K> & { readonly [ONCE_MAX]: true };

const ONCE_MAX: unique symbol = Symbol("asked once max");

/** `max`, asked each pane once per tree (a `max` already asked once is returned as it is). @internal */
export function askOnceMax<K>(max: MaxSize<K>): AskedOnceMax<K> {
  if ((max as Partial<AskedOnceMax<K>>)[ONCE_MAX]) return max as AskedOnceMax<K>;
  const asked = new WeakMap<Split<K>, Map<K, Partial<Size> | undefined>>();
  const once = (pane: K, tree: Split<K>): Partial<Size> | undefined => {
    let byPane = asked.get(tree);
    if (!byPane) asked.set(tree, (byPane = new Map<K, Partial<Size> | undefined>()));
    if (!byPane.has(pane)) byPane.set(pane, max(pane, tree));
    return byPane.get(pane);
  };
  return Object.assign(once, { [ONCE_MAX]: true as const });
}

/**
 * A change's solve (`layOutChange`): the layout options with an aim. Each split is classed as the host's options class
 * it; where the class reads the ratio (`"ratio"`, or `"squeezed"`, a short room), the ratio is first chosen by
 * `decideSplit` on the sides' needs under `aim.floor` (what each pane is owed), at the stored ratio, and the split is
 * then decided as the host's options decide it at that ratio. Each split so decided goes into `aim.read`. The aim
 * never changes how a split is classed.
 *
 * `aim.yields` (an expand's opening line, `layOutExpand`): a side that holds a pane opening along `axis` (across its
 * fold an opening pane claims nothing). Along the fold, room comes from the nearest first. At a split whose ratio is
 * read and where exactly one side holds the opening line, that side is raised to what its line needs (`Needs.leastOn`:
 * a sibling on the line counted at what it is owed where its split reads a ratio, at its least size where none is
 * read) and is never cut below what the stored layout gives it (`aim.stored`); the other side gives down to what it
 * is owed and never grows. In a short room the other side keeps what it is owed and the opening side takes the rest.
 * So an opening pane ends at its least size, never above it, and a side further out gives only where the nearer ones
 * are at what they are owed. `aim.least`: the line's need of a side where the caller measures it (a fold's kept split,
 * laid out on its own). `aim.stored`: each split's side lengths in the stored layout, by node (`sides` records them).
 * `aim.cap`: the most a side's line can take with its opening panes at their least sizes (`Needs.capOn`), where the
 * caller measures it; past it the other side takes the rest, so no opening pane is drawn above its least size.
 *
 * `sides`: where each decided split's side lengths along its axis go, by node, as laid out (a fold's kept split as
 * drawn). @internal
 */
export interface AimedSplitOptions<K> extends SplitOptions<K> {
  readonly aim?: {
    readonly floor: (child: Split<K>, axis: Axis, split: Split<K>) => MinLength;
    readonly read: Set<Split<K>>;
    readonly yields?: (child: Split<K>, axis: Axis) => boolean;
    readonly least?: (child: Split<K>) => number;
    readonly stored?: ReadonlyMap<Split<K>, readonly [number, number]>;
    readonly cap?: (child: Split<K>) => number;
  };
  readonly sides?: Map<Split<K>, readonly [number, number]>;
}

/** `pane`'s least size in `tree` as the rules read it: each dimension finite and above 0, else 0. @internal */
export const leastOf = <K>(min: LeastSize<K>, pane: K, tree: Split<K>): Size => leastSize(min(pane, tree));

/** A least size as the rules read it: each dimension finite and above 0, else 0. @internal */
export const leastSize = (answer: Size): Size => {
  const s = answer as Size | undefined; // a host in plain JS may answer nothing
  return { width: px(s?.width), height: px(s?.height) };
};

/** A laid-out split: the box it divides, its axis and ratio in effect, and the strip between its two sides. */
export interface SplitGeometry {
  readonly rect: Rect;
  readonly axis: "x" | "y";
  /**
   * The first side's share in effect: the middle of the gutter lies at the box's start plus its extent times this
   * (for a fixed-length child, the middle of the gutter after the first side over the extent). For a master split
   * it is the master area's share (clamped to 0.05..0.95) of the room less the gap, measured from the master's own
   * side: with the master on the right, ratio 0.3 in 1000 with a gap of 10, the divider lies at 693..703.
   */
  readonly ratio: number;
  /** The gutter between the two sides, as a rect inside `rect`; null where the split has none. */
  readonly divider: Rect | null;
  /** The step of `decideSplit` that decided the split; `"ratio"` for a master split. */
  readonly step: SplitStep;
  /**
   * The two sides' needs as this split read them (each side's floor as it measures it, its kept length, or a nested
   * split's need): what a host passes to `decideSplit` for this split. Null without `floor`, and for a master split.
   */
  readonly needs: readonly [number, number] | null;
  /**
   * The two sides' upper caps as this split read them (`Infinity` for an uncapped side): what a host passes as
   * `SplitSide.max` to `decideSplit` for this split. Null whenever both sides are uncapped, without `options.max`, and
   * for a master or unaxised split.
   */
  readonly caps: readonly [number, number] | null;
}

/**
 * A tree laid out: every open pane's rect, the geometry of each split that has an `id` and is drawn with its two sides,
 * and, under a fold (`layoutSplitTree`'s `fold`), each folded pane's segment of its spine and the folds, outermost
 * first. Without a fold, `spines` and `folds` are empty. A segment in `spines` is a content position, placed from its
 * rail box's top or left: it is where the segment is painted only where the rail's content fits its box
 * (`SplitFoldGeometry.railContentLength`) and the host's offset is 0; `paintedSpines` gives where each is painted at a
 * rail offset.
 */
export interface SplitLayout<K> {
  readonly panes: Map<K, Rect>;
  readonly splits: Map<string, SplitGeometry>;
  readonly spines: Map<K, Rect>;
  readonly folds: readonly SplitFoldGeometry<K>[];
}

/**
 * Whether the 5 % net is on for a side whose floor answered `floor` (undefined: the host gives no `floor`): a floor's
 * `net: false` wins, then `SplitOptions.net`. @internal
 */
export const netOf = (net: SplitOptions<unknown>["net"], floor: MinLength | undefined): boolean =>
  floor?.net !== false && net !== "off" && (net === "always" || floor !== undefined);

/** Throws where a split tree's fold reaches a function that answers for the tree unfolded; `fold: undefined` is none. @internal */
export function refuseFold(options: object, name: string): void {
  if ("fold" in options && options.fold !== undefined) throw new Error(`${name} does not fold a split tree: use layoutSplitTree`);
}

/** A node that splits its rect in two. @internal */
export type Branch<K> = Exclude<Split<K>, { readonly pane: K }>;
