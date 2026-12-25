/**
 * What each side of a split needs, at least takes and at most takes, read from the host's answers once per layout
 * (`Needs`), and the need of a whole tree (`splitNeed`). Internal beside `splitNeed`: see ./index.
 */
import type { Axis } from "../../side";
import type { Split } from "../split";
import { capPx, ratioFitExtent, type FixedLength } from "../split-decision";
import { askOnce, askOnceMax, leastOf, netOf, px, refuseFold, usable, type AimedSplitOptions, type Branch, type LeastSize, type MaxSize, type MinLength, type SplitOptions } from "./options";

/** A map from node to a map of keys, made on first use. */
const slot = <K, V>(maps: Map<Split<K>, Map<string, V>>, node: Split<K>): Map<string, V> => {
  let m = maps.get(node);
  if (!m) maps.set(node, (m = new Map<string, V>()));
  return m;
};

/**
 * The needs of one layout, and the host's answers they read: `floor` is asked at most once per node, axis and
 * measuring split, `fixed` once per node and axis. A need reads what the layout reads, from where it reads it: a
 * node's own floor as measured by the nearest split above it that runs along the axis (none: 0, not asked), a kept
 * length of a split's direct child along its axis, and a nested split's sides, along it (with its net, where a ratio
 * decides it) or across it. A master split
 * and a split with no axis are not looked into. `fixedAcross` never enters a need. With `min`, each side's least size
 * too (`least`). The fold's drawn step reads the least sizes from one of its own. @internal
 */
export class Needs<K> {
  private readonly options: SplitOptions<K>;
  private readonly gap: number;
  private readonly handle: number;
  private readonly floors = new Map<Split<K>, Map<string, MinLength>>();
  private readonly fixeds = new Map<Split<K>, Map<string, FixedLength | undefined>>();
  private readonly found = new Map<Split<K>, Map<string, number>>();
  private readonly leasts = new Map<Split<K>, Map<string, number>>();
  private readonly caps = new Map<Split<K>, Map<string, number>>();
  private readonly ids = new Map<Split<K>, number>();
  /** The tree being laid out, which `min` and `max` are asked for; null for none. */
  private readonly tree: Split<K> | null;
  private readonly min: LeastSize<K> | undefined;
  private readonly max: MaxSize<K> | undefined;

  constructor(options: SplitOptions<K>, gap: number, handle: number, tree: Split<K> | null) {
    this.options = options;
    this.gap = gap;
    this.handle = handle;
    this.tree = tree;
    this.min = options.min ? askOnce(options.min) : undefined;
    this.max = options.max ? askOnceMax(options.max) : undefined;
  }

  /** The key of an axis and a measuring split. */
  private key(axis: Axis, split: Split<K> | null): string {
    if (split === null) return axis;
    let id = this.ids.get(split);
    if (id === undefined) this.ids.set(split, (id = this.ids.size));
    return `${axis} ${id}`;
  }

  /** A split's gutter: its own gap, else the layout's, plus the handle. */
  gutter(split: Branch<K>): number {
    return (split.gap === undefined ? this.gap : px(split.gap)) + this.handle;
  }

  /** The host's floor of `node` along `axis`, as `split` measures it. */
  floor(node: Split<K>, axis: Axis, split: Split<K>): MinLength {
    const m = slot(this.floors, node);
    const k = this.key(axis, split);
    let f = m.get(k);
    if (f === undefined) m.set(k, (f = this.options.floor!(node, axis, split)));
    return f;
  }

  /** Whether the 5 % net is on for `child`, a direct child of `split`, which runs along `axis` (`netOf`). */
  net(child: Split<K>, axis: Axis, split: Split<K>): boolean {
    return netOf(this.options.net, this.options.floor ? this.floor(child, axis, split) : undefined);
  }

  /** The host's fixed length of `child` along a split on `axis`. */
  fixed(child: Split<K>, axis: Axis): FixedLength | undefined {
    const m = slot(this.fixeds, child);
    if (!m.has(axis)) m.set(axis, this.options.fixed?.(child, axis));
    return m.get(axis);
  }

  /** The need of `child`, a direct child of `split`, which runs along `axis`: its kept length, or its own need. */
  side(child: Split<K>, axis: Axis, split: Split<K>): number {
    const f = this.fixed(child, axis);
    if (f?.keep && usable(f.length)) return f.length;
    return this.of(child, axis, split);
  }

  /** The need of `node` along `axis`, measured by `split` (null: no split above it runs along `axis`). */
  of(node: Split<K>, axis: Axis, split: Split<K> | null): number {
    const m = slot(this.found, node);
    const k = this.key(axis, split);
    const known = m.get(k);
    if (known !== undefined) return known;
    const own = split === null ? 0 : px(this.floor(node, axis, split).min);
    let need = own;
    if (!("pane" in node) && !node.master && node.axis !== undefined) {
      need = node.axis === axis ? Math.max(own, this.along(node, axis)) : Math.max(own, this.of(node.a, axis, split), this.of(node.b, axis, split));
    }
    m.set(k, need);
    return need;
  }

  /**
   * The least size of `child`, a direct child of `split`, which runs along `axis` (`SplitOptions.min`): its kept
   * length; else its pane's least size (capped at its fixed length that is not kept), or for a nested split with an
   * axis its sides' along it and the gutter, the largest of theirs across it (a master split and a split with no axis:
   * none); never under its need. Asked only with `min`.
   */
  least(child: Split<K>, axis: Axis, split: Split<K>): number {
    const m = slot(this.leasts, child);
    const k = this.key(axis, split);
    const known = m.get(k);
    if (known !== undefined) return known;
    const fixed = this.fixed(child, axis);
    let least: number;
    if (fixed?.keep && usable(fixed.length)) least = fixed.length;
    else {
      const capped = "pane" in child && usable(fixed?.length) ? Math.min(this.within(child, axis, split), fixed.length) : this.within(child, axis, split);
      least = Math.max(this.options.floor ? this.side(child, axis, split) : 0, capped);
    }
    m.set(k, least);
    return least;
  }

  /**
   * What the line of the sides `on` marks (an expand's opening line) needs of `child`, a direct child of `split`, along
   * `axis`: along a nested split on that line, each side's (on the line where `on` marks it; else, where the split
   * reads a ratio, its `off` length, what it is owed, and where a fixed length decides it, its least size) and the
   * gutter; across one, the side on the line's, or the other side's `off` length where that is longer. A pin on the
   * line reads its least sizes there; a sibling a ratio parts from the line asks only what it is owed. Asked only with
   * `min`.
   */
  leastOn(child: Split<K>, axis: Axis, split: Split<K>, on: (c: Split<K>) => boolean, off: (c: Split<K>, axis: Axis, split: Split<K>) => number): number {
    if (!on(child) || "pane" in child || child.master || child.axis === undefined) return this.least(child, axis, split);
    if (child.axis === axis) {
      const reads = ![child.a, child.b].some((c) => usable(this.fixed(c, axis)?.length));
      const sideOn = (s: Split<K>): number => (on(s) ? this.leastOn(s, axis, child, on, off) : reads ? off(s, axis, child) : this.least(s, axis, child));
      return sideOn(child.a) + this.gutter(child) + sideOn(child.b);
    }
    const across = (side: Split<K>): number => (on(side) ? this.leastOn(side, axis, split, on, off) : off(side, axis, split));
    return Math.max(across(child.a), across(child.b));
  }

  /**
   * The most the line of the sides `on` marks can take in `child` (a direct child of `split`, along `axis`) with its
   * opening panes at their least sizes, as the next layout shares it: a pane, its least size; across a nested split, no
   * bound (the side beside the line takes any extent); along one, each side's and the gutter: on the line, this bound;
   * beside it, where the split reads a ratio, what the stored layout gives it (`stored`, by split; no bound unknown),
   * where a fixed length decides it, its kept length, else the larger of its fixed length and its least size. A side on
   * the line that is kept, or pinned no longer than its bound, sets no bound: the other side takes the rest.
   */
  capOn(child: Split<K>, axis: Axis, split: Split<K>, on: (c: Split<K>) => boolean, stored: (s: Split<K>) => readonly [number, number] | undefined): number {
    if ("pane" in child) return this.least(child, axis, split);
    if (child.master || child.axis !== axis) return Infinity;
    const fixedOf = (s: Split<K>): FixedLength | undefined => {
      const f = this.fixed(s, axis);
      return usable(f?.length) ? f : undefined;
    };
    const reads = !fixedOf(child.a) && !fixedOf(child.b);
    const lengths = stored(child);
    const sideCap = (s: Split<K>, i: 0 | 1): number => {
      const f = fixedOf(s);
      if (on(s)) {
        const c = this.capOn(s, axis, child, on, stored);
        return f && (f.keep || f.length <= c) ? Infinity : c;
      }
      if (reads) return lengths ? lengths[i] : Infinity;
      if (f) return f.keep ? f.length : Math.max(f.length, this.least(s, axis, child));
      return this.least(s, axis, child);
    };
    return sideCap(child.a, 0) + this.gutter(child) + sideCap(child.b, 1);
  }

  /** The least size of `node` along `axis` from what it holds, measured by `split`: its pane's, or its sides'. */
  private within(node: Split<K>, axis: Axis, split: Split<K>): number {
    if ("pane" in node) return leastOf(this.min!, node.pane, this.tree!)[axis === "x" ? "width" : "height"];
    if (node.master || node.axis === undefined) return 0;
    if (node.axis === axis) return this.least(node.a, axis, node) + this.gutter(node) + this.least(node.b, axis, node);
    // Across: the larger of its sides', each no less than its need as `split` measures it.
    const across = (side: Split<K>): number => Math.max(this.options.floor ? this.of(side, axis, split) : 0, this.within(side, axis, split));
    return Math.max(across(node.a), across(node.b));
  }

  /**
   * The upper cap of `child`, a direct child of `split`, which runs along `axis` (`SplitOptions.max`): a kept child
   * reports its `fixed.length`; a non-kept pinned child reports `max(fixed.length, ownNeed)`; a leaf reports its cap
   * raised to at least its least size (`min`) and own floor (`floor`); a nested split along `axis` sums its sides and
   * gutter; a nested split across `axis` takes `Math.max` of its sides; a master or unaxised split reports `Infinity`.
   */
  cap(child: Split<K>, axis: Axis, split: Split<K>): number {
    if (!this.max) return Infinity;
    const m = slot(this.caps, child);
    const k = this.key(axis, split);
    const known = m.get(k);
    if (known !== undefined) return known;
    const f = this.fixed(child, axis);
    let c: number;
    if (f?.keep && usable(f.length)) c = f.length;
    else if (usable(f?.length)) c = Math.max(f.length, this.options.floor ? this.side(child, axis, split) : 0);
    else c = this.capWithin(child, axis, split);
    m.set(k, c);
    return c;
  }

  /** The upper cap of `node` along `axis` from what it holds, measured by `split`. */
  capWithin(node: Split<K>, axis: Axis, split: Split<K> | null): number {
    const ownNeed = this.options.floor && split !== null ? this.of(node, axis, split) : 0;
    if ("pane" in node) {
      const dim = axis === "x" ? "width" : "height";
      let c = this.max && this.tree ? capPx(this.max(node.pane, this.tree)?.[dim]) : Infinity;
      if (this.min && this.tree) c = Math.max(c, leastOf(this.min, node.pane, this.tree)[dim]);
      return Math.max(c, ownNeed);
    }
    if (node.master || node.axis === undefined) return Infinity;
    if (node.axis === axis) {
      return Math.max(ownNeed, this.cap(node.a, axis, node) + this.gutter(node) + this.cap(node.b, axis, node));
    }
    return Math.max(ownNeed, this.capWithin(node.a, axis, split), this.capWithin(node.b, axis, split));
  }

  /**
   * The need of `split` along its own axis: both sides' needs and its gutter; where a ratio decides it (no usable fixed
   * length on either side) and its net is on, the least extent at which the net's 5 % (bounded by caps) fits as well.
   */
  private along(split: Branch<K>, axis: Axis): number {
    const a = this.side(split.a, axis, split);
    const b = this.side(split.b, axis, split);
    const led = [split.a, split.b].some((c) => usable(this.fixed(c, axis)?.length));
    const net = !led && this.net(split.a, axis, split) && this.net(split.b, axis, split);
    const capA = this.max ? this.cap(split.a, axis, split) : Infinity;
    const capB = this.max ? this.cap(split.b, axis, split) : Infinity;
    return ratioFitExtent(a, b, this.gutter(split), net, capA, capB);
  }
}

/**
 * The least length `tree` lands at along `axis`, laid out alone in an area with `options`: where the area is at
 * least this long (allowing 1e-9 of it) along `axis`, no split on the way is squeezed by its needs, the net on or
 * off (a split a ratio decides with its net on needs room for the net's 5 % of its extent too). Except where the host
 * gives a split node its own kept or across length shorter than its need: that length is taken as it is, the splits
 * inside it along that axis are squeezed at any size, and its panes may land under their floors. A fixed length that
 * is not kept is no exception: a split node pinned shorter than its need lands at that need. It reads `floor`
 * and `fixed` as the layout does; no split measures the root, so a pane alone needs 0, and a split's own floor
 * counts only where a split above it measures it. 0 without `floor`. Not a side's need inside a tree: that is
 * `SplitGeometry.needs`, measured by its split. Not `StackFit.need` (what a stack's forms need).
 */
export function splitNeed<K>(tree: Split<K> | null, axis: Axis, options: SplitOptions<K> = {}): number {
  refuseFold(options, "splitNeed");
  if (!tree || !options.floor) return 0;
  return new Needs(options, px(options.gap), px(options.handle), tree).of(tree, axis, null);
}

/** The needs under an aim's floors, for one layout, or null with no aim. @internal */
export const aimNeeds = <K>(options: AimedSplitOptions<K>, tree: Split<K> | null = null): Needs<K> | null =>
  options.aim ? new Needs({ ...options, floor: options.aim.floor }, px(options.gap), px(options.handle), tree) : null;
