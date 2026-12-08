/**
 * The layout of a change to a tiling tree: a drop's, an expand's. One function, so the drag and a host's own changes
 * lay a change out, and judge it, the same way. See docs/placement.md, Entry: tiling.
 */
import { EPS, type Rect, type Size } from "../geometry";
import type { Axis } from "../side";
import { leastOf, type LeastSize, type MinLength, type SplitLayout } from "./layout";
import { panesOf, type Split } from "./split";
import { layoutSplitTreeRatios, type FoldingSplitOptions } from "./tree-layout";
import type { TilingFit, TilingTree } from "./tree";

/** What `layOutChange` reads: the adapter's `split` and `ratios`, the stage, each pane's least size, and the layout options. */
export interface TilingChangeOptions<T, K> extends FoldingSplitOptions<K> {
  readonly ops: Pick<TilingTree<T, K>, "split" | "ratios">;
  /** The stage the tree is laid out in, px. */
  readonly area: Rect;
  /** Each pane's least size (`LeastSize`). */
  readonly min: LeastSize<K>;
}

/** Which panes a change names first when several fall short, and which must be drawn open. */
export interface TilingChangeJudged<K> {
  /** Panes named first, in order (a drop: the subject, then the pane at the target). Default: none. */
  readonly first?: readonly K[];
  /** Panes that fall short when the layout folds them onto a spine (a drop: the subject). Default: none. */
  readonly open?: readonly K[];
}

/** A change laid out: the tree to commit, that tree laid out, and the first pane it leaves short of what it is owed. */
export interface TilingChange<T, K> extends SplitLayout<K> {
  /** The changed tree, with the ratios its panes gave way to written in (`TilingTree.ratios`), or as it came where none was written. */
  readonly tree: T;
  /** The first pane the layout leaves under what it is owed (`TilingFit`), or null. */
  readonly short: TilingFit<K> | null;
}

/** Two ratios this close are the same divider. */
const RATIO_EPS = 1e-9;

const usable = (v: number | undefined): boolean => v !== undefined && Number.isFinite(v) && v > 0;

const dimensionOf = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");

/**
 * `tree`, a changed tree, laid out so that what can fit does, and judged.
 *
 * Each pane is **owed** its least size (`options.min`), or in each dimension its size in `before` where that is
 * smaller (`before`: the layout before the change, by pane; a pane not in it is owed its least size). Then:
 *
 * 1. The tree is laid out with the options as they are (the host's ordinary floors). Where that gives every pane drawn
 *    open what it is owed, it is the result: no ratio is written, nothing moves that need not.
 * 2. Else the tree is solved with the owed floors (each pane's owed length as its floor, the net as the host's floor
 *    says, a split node's own floor 0, a master split's the host's), so every split on the way up divides its room by
 *    its sides' owed needs and the panes give way, each no further than it is owed. The ratio the solve drew is written
 *    into the tree (`ops.ratios`) on every split the returned tree's next layout reads a ratio from: each split a
 *    ratio decides, and each split a pin decides that the next layout puts in a short room. Nothing else on a split a
 *    pin decides. Fixed lengths are kept: a pinned pane does not give way.
 * 3. The written tree is laid out with the ordinary floors again: that layout is the result, judged and committed. The
 *    owed floors never reach it, so laying the committed tree out again changes nothing.
 *
 * `short` is the first pane drawn open that the result leaves under what it is owed, width before height; the panes
 * in `judged.first` first, then those of the tree's split, in order. A pane in `judged.open` that the result folds onto
 * a spine falls short too (`gets` 0, in the dimension its fold runs along). Null where `area` has no width or no
 * height. `options` is never changed: the owed floors are a new object per call.
 */
export function layOutChange<T, K>(tree: T, before: ReadonlyMap<K, Rect>, options: TilingChangeOptions<T, K>, judged: TilingChangeJudged<K> = {}): TilingChange<T, K> {
  const { ops, area } = options;
  const owedOf = new Map<K, Size>();
  const owed = (pane: K): Size => {
    let o = owedOf.get(pane);
    if (o === undefined) {
      const least = leastOf(options.min, pane);
      const now = before.get(pane);
      o = now ? { width: Math.min(least.width, Math.max(0, now.width)), height: Math.min(least.height, Math.max(0, now.height)) } : least;
      owedOf.set(pane, o);
    }
    return o;
  };
  const first = judged.first ?? [];
  const open = new Set(judged.open ?? []);
  const measured = area.width > 0 && area.height > 0;

  const shortOf = (split: Split<K> | null, laid: SplitLayout<K>): TilingFit<K> | null => {
    if (!measured) return null;
    const names = new Set<K>([...first, ...panesOf(split)]);
    for (const pane of names) {
      const r = laid.panes.get(pane);
      const o = owed(pane);
      if (!r) {
        if (!open.has(pane)) continue;
        const fold = laid.folds.find((f) => f.panes.includes(pane));
        const dimension = dimensionOf(fold?.axis ?? "x");
        return { code: "fit", pane, dimension, needs: o[dimension], gets: 0 };
      }
      if (r.width < o.width - EPS) return { code: "fit", pane, dimension: "width", needs: o.width, gets: r.width };
      if (r.height < o.height - EPS) return { code: "fit", pane, dimension: "height", needs: o.height, gets: r.height };
    }
    return null;
  };

  const split = ops.split(tree);
  const plainRatios = new Map<Split<K>, number>();
  const plainRooms = new Set<Split<K>>();
  const plain = layoutSplitTreeRatios(split, area, options, plainRatios, plainRooms);
  const plainShort = shortOf(split, plain);
  if (!plainShort) return { ...plain, tree, short: null };

  // The owed solve: the host's options with each pane's owed length as its floor, a new object for this change.
  const hostFloor = options.floor;
  const floor = (child: Split<K>, axis: Axis, at: Split<K>): MinLength => {
    const host = hostFloor?.(child, axis, at);
    const net = host ? host.net : false;
    if ("pane" in child) return { min: owed(child.pane)[dimensionOf(axis)], ...(net === undefined ? {} : { net }) };
    if (child.master) return host ?? { min: 0 };
    return { min: 0, ...(net === undefined ? {} : { net }) };
  };
  // The least sizes the solve reads where a pin decides a split are the owed sizes too.
  const solved = new Map<Split<K>, number>();
  layoutSplitTreeRatios(split, area, { ...options, floor, min: owed }, solved);

  /** Whether a ratio decides `node`: no usable fixed length on either side, along its axis (either, with none). */
  const ratioLed = (node: Split<K>): boolean => {
    if ("pane" in node || node.master) return false;
    const axes: readonly Axis[] = node.axis ? [node.axis] : ["x", "y"];
    return !axes.some((axis) => usable(options.fixed?.(node.a, axis)?.length) || usable(options.fixed?.(node.b, axis)?.length));
  };
  // A change writes the ratio its solve drew on every split the returned tree's next layout reads a ratio from: each
  // split a ratio decides, and each split a pin decides that the next layout puts in a short room (there the ratio
  // decides between the needs, the pin claims nothing). Nothing else on a split a pin decides.
  const writes = new Map<Split<K>, number>();
  for (const [node, ratio] of solved) {
    const was = plainRatios.get(node);
    if (ratioLed(node) && !(was !== undefined && Math.abs(was - ratio) <= RATIO_EPS)) writes.set(node, ratio);
  }
  return closeWrites(tree, split, solved, writes, ratioLed, { laid: plain, rooms: plainRooms, short: plainShort }, options, shortOf);
}

/**
 * The write's closure: lay the written tree out, and where that layout reads a ratio from a split a pin decides (a
 * short room) that carries another ratio than the solve drew there, write the solve's ratio, and lay out again, until
 * a pass finds nothing new. Each split gets one value, the solve's ratio, whichever pass finds it; each pass adds at
 * least one split not met before, so the passes are at most the splits a pin decides, plus one, and a run past that
 * throws.
 */
function closeWrites<T, K>(
  tree: T,
  split: Split<K> | null,
  solved: ReadonlyMap<Split<K>, number>,
  writes: Map<Split<K>, number>,
  ratioLed: (node: Split<K>) => boolean,
  plain: { readonly laid: SplitLayout<K>; readonly rooms: ReadonlySet<Split<K>>; readonly short: TilingFit<K> | null },
  options: TilingChangeOptions<T, K>,
  shortOf: (split: Split<K> | null, laid: SplitLayout<K>) => TilingFit<K> | null,
): TilingChange<T, K> {
  const { ops, area } = options;
  const pinned: Split<K>[] = [];
  const walk = (node: Split<K> | null): void => {
    if (!node || "pane" in node) return;
    if (!node.master && !ratioLed(node)) pinned.push(node);
    walk(node.a);
    walk(node.b);
  };
  walk(split);
  const met = new Set<Split<K>>();
  let written = tree;
  let writtenSplit = split;
  let rooms: ReadonlySet<Split<K>> = plain.rooms;
  let laid = plain.laid;
  if (writes.size > 0) {
    written = ops.ratios(tree, writes);
    writtenSplit = ops.split(written);
    const next = new Set<Split<K>>();
    laid = layoutSplitTreeRatios(writtenSplit, area, options, new Map(), next);
    rooms = next;
  }
  for (let pass = 0; ; pass++) {
    if (pass > pinned.length) throw new Error("layOutChange: the ratio write did not close within its bound");
    const twins = new Map<Split<K>, Split<K>>();
    pairSplits(split, writtenSplit, twins);
    let more = false;
    for (const node of pinned) {
      if (met.has(node) || !rooms.has(twins.get(node)!)) continue;
      met.add(node);
      const ratio = solved.get(node);
      if (ratio === undefined || (node.ratio !== undefined && Math.abs(node.ratio - ratio) <= RATIO_EPS)) continue;
      writes.set(node, ratio);
      more = true;
    }
    if (!more) break;
    written = ops.ratios(tree, writes);
    writtenSplit = ops.split(written);
    const next = new Set<Split<K>>();
    laid = layoutSplitTreeRatios(writtenSplit, area, options, new Map(), next);
    rooms = next;
  }
  if (writes.size === 0) return { ...plain.laid, tree, short: plain.short };
  return { ...laid, tree: written, short: shortOf(writtenSplit, laid) };
}

/** Each split of `a` mapped to the split at its place in `b`, a tree of the same shape (ratios aside). */
function pairSplits<K>(a: Split<K> | null, b: Split<K> | null, out: Map<Split<K>, Split<K>>): void {
  if (!a || !b || "pane" in a || "pane" in b) return;
  out.set(a, b);
  pairSplits(a.a, b.a, out);
  pairSplits(a.b, b.b, out);
}
