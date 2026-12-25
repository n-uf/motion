/**
 * The layout of a change to a tiling tree: a drop's, a host's own (`layOutChange`), and an expand's (`layOutExpand`),
 * on one solve and one write, so every change is laid out and judged the same way. See docs/placement.md, Entry: tiling.
 */
import { under, type Rect, type Size } from "../geometry";
import type { Axis } from "../side";
import { askOnce, askOnceMax, leastOf, netOf, type AimedSplitOptions, type LeastSize, type MinLength, type SplitLayout } from "./layout";
import { panesOf, type Split } from "./split";
import { layoutSplitTreeRatios, type FoldingSplitOptions } from "./tree-layout";
import type { TilingFit, TilingTree } from "./tree";

/** What `layOutChange` reads: the adapter's `split` and `ratios`, the stage, each pane's least size, and the layout options. */
export interface TilingChangeOptions<T, K> extends FoldingSplitOptions<K> {
  readonly ops: Pick<TilingTree<T, K>, "split" | "ratios">;
  /** The stage the tree is laid out in, px. */
  readonly area: Rect;
  /** Each pane's least size (`LeastSize`), asked for the tree being laid out, each pane once per tree. */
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

/** Two layouts whose panes lie this close, px, are the same layout. */
const PX_EPS = 1e-6;

const dimensionOf = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");

/** The options with `min` (and `max`, if set) asked each pane once per tree for the whole call: a new object. */
const askedOnce = <T, K>(options: TilingChangeOptions<T, K>): TilingChangeOptions<T, K> => ({
  ...options,
  min: askOnce(options.min),
  ...(options.max ? { max: askOnceMax(options.max) } : {}),
});

/** The entry a solve and write runs for, named in its errors. */
type Entry = "layOutChange" | "layOutExpand";

/**
 * `tree`, a changed tree, laid out so that what can fit does, and judged.
 *
 * Each pane is **owed** its least size in the changed tree (`options.min`, asked for that tree), or in each dimension
 * its size in `before` where that is smaller (`before`: the layout before the change, by pane; a pane not in it is owed its least size). Then:
 *
 * 1. The tree is laid out with the options as they are (the host's ordinary floors). Where that gives every pane drawn
 *    open what it is owed, it is the result: no ratio is written, nothing moves that need not.
 * 2. Else the tree is solved. The solve models the next layout. It classes each split as the next layout will, by the
 *    full needs and least sizes. Where the next layout reads a ratio (a split a ratio decides, or any split in a short
 *    room), the solve chooses that ratio, aiming at what each pane is owed (each pane's owed length as its floor, the
 *    net as the host's floor says, a split node's own floor 0), and the change writes it into the tree
 *    (`ops.ratios`). Where the next layout reads a pin and least sizes, the solve decides as the layout will and writes
 *    nothing. A change writes the ratio its solve drew on every split the returned tree's next layout reads a ratio
 *    from in a short room. Nothing else on a split a pin decides. Fixed lengths are kept: a pinned pane does not give
 *    way.
 * 3. The written tree is laid out with the ordinary floors again: that layout is the result, judged and committed. It
 *    is the solve's layout, to the pixel; where it is not, the change throws (a fault of this module). The owed sizes
 *    never reach it, so laying the committed tree out again changes nothing.
 *
 * `short` is the first pane drawn open that the result leaves under what it is owed, width before height; the panes
 * in `judged.first` first, then those of the tree's split, in order. A pane in `judged.open` that the result folds onto
 * a spine falls short too (`gets` 0, in the dimension its fold runs along). Null where `area` has no width or no
 * height. `options` is never changed: the owed floors are a new object per call.
 */
export function layOutChange<T, K>(tree: T, before: ReadonlyMap<K, Rect>, given: TilingChangeOptions<T, K>, judged: TilingChangeJudged<K> = {}): TilingChange<T, K> {
  const options = askedOnce(given);
  const { ops, area } = options;
  // The tree being laid out: what `min` is asked for (`LeastSize`).
  const split = ops.split(tree);
  const owedOf = new Map<K, Size>();
  const owed = (pane: K): Size => {
    let o = owedOf.get(pane);
    if (o === undefined) {
      const least = split ? leastOf(options.min, pane, split) : { width: 0, height: 0 };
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
      if (under(r.width, o.width)) return { code: "fit", pane, dimension: "width", needs: o.width, gets: r.width };
      if (under(r.height, o.height)) return { code: "fit", pane, dimension: "height", needs: o.height, gets: r.height };
    }
    return null;
  };

  const plainRooms = new Set<Split<K>>();
  const plain = layoutSplitTreeRatios(split, area, options, new Map(), plainRooms);
  const plainShort = shortOf(split, plain);
  if (!plainShort) return { ...plain, tree, short: null };

  const solved = solveAndWrite(tree, split, plain, plainRooms, options, owed, "layOutChange");
  return { ...solved.laid, tree: solved.tree, short: shortOf(solved.split, solved.laid) };
}

/** What an opening pane holds collapsed: the axis it is folded along, and its length there (its bar), px. */
export interface TilingCollapsed {
  readonly axis: Axis;
  readonly length: number;
}

/** An expand laid out (`layOutExpand`): a change's result, and the opening pane the expand cannot open, if any. */
export interface TilingExpand<T, K> extends TilingChange<T, K> {
  /**
   * Null, or the first opening pane the expand is refused for, in the refusal shape of a change (`TilingFit`: what its
   * least size asks along its fold, what the stored layout gives it): nothing can be spared for it. A refusal is all or
   * nothing: on a refusal nothing changed, every opening pane stays collapsed and nothing of the result is applied
   * (`tree` is the tree as it came, laid out as stored; `short` is null).
   */
  readonly refused: TilingFit<K> | null;
}

/**
 * `tree`, with the panes in `collapsed` open, laid out as an expand of them: `collapsed` holds each opening pane and
 * what it holds collapsed (`TilingCollapsed`: the axis it is folded along and its length there). No other pane's
 * layout before the expand is read. See docs/placement.md, *An expand*.
 *
 * 1. The layout as stored, with the panes open: `tree` laid out with the options as they are. It takes nothing from
 *    another pane and writes nothing; `tree` comes back as it came.
 * 2. The exception: where that layout gives an opening pane no more than it holds collapsed along its fold (the one
 *    comparison, `under`), the expand opens it at its least size as far as other panes can spare, by the solve of a
 *    change (`layOutChange`, step 2) in one order of claims. Each other pane is owed its least size, or what the
 *    stored layout gives it where that is less, and claims first; the opening pane's least size claims what is left.
 *    The change writes the ratios that do so, only where the next layout reads a ratio, and the next layout is the
 *    solve's. Where that still gives any opening pane no more than it holds collapsed, or leaves any other pane under
 *    what it is owed, the whole expand is `refused`: all or nothing, for every pane in `collapsed` (the first of them
 *    named).
 *
 * `short` is the first opening pane, in `collapsed`'s order, drawn under its least size, width before height (no other
 * pane is reported; null on a refusal); `refused` names the first pane the expand is refused for. Both null where
 * `area` has no width or no height. `options` is never changed.
 */
export function layOutExpand<T, K>(tree: T, collapsed: ReadonlyMap<K, TilingCollapsed>, given: TilingChangeOptions<T, K>): TilingExpand<T, K> {
  const options = askedOnce(given);
  const { ops, area } = options;
  const split = ops.split(tree);
  const plainRooms = new Set<Split<K>>();
  /** Each split's side lengths in the stored layout: what the nearest-first solve never cuts or grows past. */
  const storedSides = new Map<Split<K>, readonly [number, number]>();
  const recording: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options, sides: storedSides };
  const plain = layoutSplitTreeRatios(split, area, recording, new Map(), plainRooms);
  if (!(area.width > 0 && area.height > 0)) return { ...plain, tree, short: null, refused: null };

  /** A pane's least size in `laid`, the tree being laid out (`LeastSize`). */
  const leastIn = (pane: K, laid: Split<K> | null): Size => (laid ? leastOf(options.min, pane, laid) : { width: 0, height: 0 });
  const fitOf = (pane: K, r: Rect | undefined, laid: Split<K> | null): TilingFit<K> | null => {
    const asks = leastIn(pane, laid);
    const width = r?.width ?? 0;
    const height = r?.height ?? 0;
    if (under(width, asks.width)) return { code: "fit", pane, dimension: "width", needs: asks.width, gets: width };
    if (under(height, asks.height)) return { code: "fit", pane, dimension: "height", needs: asks.height, gets: height };
    return null;
  };
  const shortOf = (laid: SplitLayout<K>, laidTree: Split<K> | null): TilingFit<K> | null => {
    for (const pane of collapsed.keys()) {
      const r = laid.panes.get(pane);
      const fit = r ? fitOf(pane, r, laidTree) : null;
      if (fit) return fit;
    }
    return null;
  };
  /** Whether `r` gives an opening pane no more than it holds collapsed along its fold (more: what it holds is under). */
  const held = (pane: K, r: Rect | undefined): boolean => {
    const c = collapsed.get(pane)!;
    return !r || !under(c.length, r[dimensionOf(c.axis)]);
  };

  const opening = new Set<K>();
  for (const pane of collapsed.keys()) if (plain.panes.has(pane) && held(pane, plain.panes.get(pane))) opening.add(pane);
  if (opening.size === 0) return { ...plain, tree, short: shortOf(plain, split), refused: null };

  // The order of claims: every other pane is owed min(least, stored), and claims first; the opening panes yield.
  const owed = (pane: K): Size => {
    const asks = leastIn(pane, split);
    const now = plain.panes.get(pane);
    if (opening.has(pane)) {
      // Along its fold the opening pane is owed its least size; across it, what the stored layout gives: across its
      // fold the opener claims nothing.
      const across = dimensionOf(collapsed.get(pane)!.axis) === "width" ? "height" : "width";
      return { ...asks, [across]: now ? Math.min(asks[across], Math.max(0, now[across])) : asks[across] };
    }
    return now ? { width: Math.min(asks.width, Math.max(0, now.width)), height: Math.min(asks.height, Math.max(0, now.height)) } : asks;
  };
  // A side holds the opening line on a split along an opening pane's fold only: across its fold the opener claims nothing.
  const yields = (child: Split<K>, axis: Axis): boolean => panesOf(child).some((pane) => opening.has(pane) && collapsed.get(pane)!.axis === axis);
  const solved = solveAndWrite(tree, split, plain, plainRooms, options, owed, "layOutExpand", yields, storedSides);
  // Every other pane keeps what it is owed, min(least, stored), or nothing of the expand is applied.
  const othersKept = [...solved.laid.panes].every(([pane, r]) => {
    if (opening.has(pane)) return true;
    const o = owed(pane);
    return !under(r.width, o.width) && !under(r.height, o.height);
  });
  // All or nothing: one opening pane left at what it holds collapsed refuses the whole expand.
  for (const pane of opening) {
    if (othersKept && !held(pane, solved.laid.panes.get(pane))) continue;
    // Refused along its fold: what its least size asks there, and what the stored layout gives it.
    const dimension = dimensionOf(collapsed.get(pane)!.axis);
    const refused: TilingFit<K> = { code: "fit", pane, dimension, needs: leastIn(pane, split)[dimension], gets: plain.panes.get(pane)![dimension] };
    return { ...plain, tree, short: null, refused };
  }
  return { ...solved.laid, tree: solved.tree, short: shortOf(solved.laid, solved.split), refused: null };
}

/**
 * The solve of a change and its write, shared by `layOutChange` and `layOutExpand`: the host's options aimed at each
 * pane's owed length (`AimedSplitOptions`, a new object per call; `yields` and `stored`, an expand's opening line and
 * the stored layout's side lengths, for its nearest-first solve), the ratios the next layout reads written into the
 * tree, and the check that the next layout is the solve's.
 */
function solveAndWrite<T, K>(
  tree: T,
  split: Split<K> | null,
  plain: SplitLayout<K>,
  plainRooms: ReadonlySet<Split<K>>,
  options: TilingChangeOptions<T, K>,
  owed: (pane: K) => Size,
  entry: Entry,
  yields?: (child: Split<K>, axis: Axis) => boolean,
  stored?: ReadonlyMap<Split<K>, readonly [number, number]>,
): { readonly laid: SplitLayout<K>; readonly tree: T; readonly split: Split<K> | null } {
  const { ops, area } = options;
  const hostFloor = options.floor;
  const floor = (child: Split<K>, axis: Axis, at: Split<K>): MinLength => {
    const host = hostFloor?.(child, axis, at);
    // The net as the next layout reads it, said in the answer: the aim always gives a floor, the host may give none.
    const net = netOf(options.net, host);
    if ("pane" in child) return { min: owed(child.pane)[dimensionOf(axis)], net };
    if (child.master) return host ?? { min: 0, net };
    return { min: 0, net };
  };
  const solved = new Map<Split<K>, number>();
  const read = new Set<Split<K>>();
  const aimed: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options, aim: { floor, read, ...(yields ? { yields } : {}), ...(stored ? { stored } : {}) } };
  const solve = layoutSplitTreeRatios(split, area, aimed, solved);

  // A change writes the ratio its solve drew on every split the returned tree's next layout reads a ratio from in a
  // short room, and on every split a ratio decides: the splits whose ratio the solve read. Nothing else on a split a
  // pin decides. A ratio the tree stores already is not written again.
  const writes = new Map<Split<K>, number>();
  for (const node of read) {
    const ratio = solved.get(node)!;
    if (!(Math.abs(storedRatio(node) - ratio) <= RATIO_EPS)) writes.set(node, ratio);
  }
  if (writes.size === 0) {
    checkWrite(entry, split, split, plainRooms, writes, solved, plain, solve);
    return { laid: plain, tree, split };
  }
  const written = ops.ratios(tree, writes);
  const writtenSplit = ops.split(written);
  const rooms = new Set<Split<K>>();
  const laid = layoutSplitTreeRatios(writtenSplit, area, options, new Map(), rooms);
  checkWrite(entry, split, writtenSplit, rooms, writes, solved, laid, solve);
  return { laid, tree: written, split: writtenSplit };
}

/** The ratio a layout reads from a split's stored one: clamped to 0..1, 0.5 where none is stored or it is not finite. */
const storedRatio = <K>(node: Split<K>): number => {
  const r = "pane" in node ? undefined : node.ratio;
  return r === undefined || !Number.isFinite(r) ? 0.5 : Math.min(1, Math.max(0, r));
};

/**
 * The write's check: the next layout of the written tree (`laid`, with the splits it decided in a short room, `rooms`)
 * is the solve's. Every split it reads a ratio from in a short room carries the ratio the solve drew there (written, or
 * stored already), and every pane lies where the solve laid it. Anything else is a fault of this module, and throws: a
 * change never commits a tree whose next layout is not the one it judged. The error names the calling entry.
 */
function checkWrite<K>(
  entry: Entry,
  split: Split<K> | null,
  writtenSplit: Split<K> | null,
  rooms: ReadonlySet<Split<K>>,
  writes: ReadonlyMap<Split<K>, number>,
  solved: ReadonlyMap<Split<K>, number>,
  laid: SplitLayout<K>,
  solve: SplitLayout<K>,
): void {
  const twins = new Map<Split<K>, Split<K>>();
  pairSplits(split, writtenSplit, twins);
  for (const [node, twin] of twins) {
    if (!rooms.has(twin)) continue;
    const carried = writes.get(node) ?? storedRatio(node);
    const ratio = solved.get(node);
    if (ratio === undefined || !(Math.abs(carried - ratio) <= RATIO_EPS)) throw new Error(`${entry}: the next layout reads a ratio in a short room that is not the solve's`);
  }
  let off = laid.panes.size === solve.panes.size ? 0 : Infinity;
  for (const [pane, r] of solve.panes) {
    const q = laid.panes.get(pane);
    off = q ? Math.max(off, Math.abs(q.x - r.x), Math.abs(q.y - r.y), Math.abs(q.width - r.width), Math.abs(q.height - r.height)) : Infinity;
  }
  if (!(off <= PX_EPS)) throw new Error(`${entry}: the next layout of the written tree is not the solve's`);
}

/** Each split of `a` mapped to the split at its place in `b`, a tree of the same shape (ratios aside). */
function pairSplits<K>(a: Split<K> | null, b: Split<K> | null, out: Map<Split<K>, Split<K>>): void {
  if (!a || !b || "pane" in a || "pane" in b) return;
  out.set(a, b);
  pairSplits(a.a, b.a, out);
  pairSplits(a.b, b.b, out);
}
