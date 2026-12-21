/**
 * The split tree laid out: the rect of every pane of a `Split` tree in an area, and the geometry of the splits that
 * have an id. See docs/placement.md, Entry: tiling.
 */
import type { Rect, Size } from "../geometry";
import type { Axis } from "../side";
import type { SplitFoldGeometry } from "./fold";
import { masterCount, masterRatio, masterStack, type MasterOptions, type TileOptions } from "./order";
import { panesOf, type Split } from "./split";
import { capPx, decideSplit, ratioFitExtent, type FixedLength, type SplitDecision, type SplitSide, type SplitStep } from "./split-decision";

export type { FixedLength } from "./split-decision";

/** A px option: a finite number, never below 0 (anything else is 0). */
const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** A usable length: finite and above 0. */
const usable = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;

/**
 * A node's own least length along a split. `net` (default true): where neither side of a split says false, each side
 * needs at least 5 % of the extent less half the gutter where a ratio decides the split, which is the 0.05..0.95 bound
 * while the needs fit.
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
 *   no fixed length keeps the gap rule (`layoutSplit`). `giveWay` is the other policy of the same minimum: it floats
 *   the newest pane instead of squeezing the ratio, and a host chooses one for a pane.
 */
export interface SplitOptions<K> extends TileOptions {
  readonly fixed?: (child: Split<K>, axis: Axis) => FixedLength | undefined;
  readonly fixedAcross?: (child: Split<K>, axis: Axis) => number | undefined;
  readonly floor?: (child: Split<K>, axis: Axis, split: Split<K>) => MinLength;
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

/** The needs under an aim's floors, for one layout, or null with no aim. @internal */
export const aimNeeds = <K>(options: AimedSplitOptions<K>, tree: Split<K> | null = null): Needs<K> | null =>
  options.aim ? new Needs({ ...options, floor: options.aim.floor }, px(options.gap), px(options.handle), tree) : null;

/**
 * Where an aim applies to a split decided at `d` (its class reads the ratio): the ratio the aim chooses, by
 * `decideSplit` on the sides' needs under the aim's floors at the stored ratio (where exactly one side holds the
 * opening line, the ratio of the nearest-first model: `AimedSplitOptions`); else null. `stored`: the split's side
 * lengths in the stored layout; without them the line's side gets its need and no more. @internal
 */
function aimedRatio<K>(
  aim: Needs<K> | null,
  d: SplitDecision,
  tree: Branch<K>,
  axis: Axis,
  extent: number,
  gutter: number,
  yields?: (child: Split<K>) => boolean,
  least?: (child: Split<K>) => number,
  stored?: readonly [number, number],
  cap?: (child: Split<K>) => number,
  max?: readonly [number, number] | null,
): number | null {
  if (!aim || (d.step !== "ratio" && d.step !== "squeezed")) return null;
  // The side holding the opening line asks at least what its line needs (`least`), so a pin decided inside it has the
  // room its least sizes claim before the pin.
  const side = (child: Split<K>, i: 0 | 1): SplitSide => {
    const need = aim.side(child, axis, tree);
    return {
      need: least && yields?.(child) ? Math.max(need, least(child)) : need,
      net: aim.floor(child, axis, tree).net !== false,
      ...(max ? { max: max[i] } : {}),
    };
  };
  const a = side(tree.a, 0);
  const b = side(tree.b, 1);
  const at = decideSplit(extent, gutter, tree.ratio, a, b);
  if (!yields) return at.ratio;
  const ya = yields(tree.a);
  if (ya === yields(tree.b)) return at.ratio;
  if (!stored) return decideSplit(extent, gutter, ya ? 0 : 1, a, b).ratio;
  // Nearest first: the other side gives down to what it is owed and never grows past what the stored layout gives it;
  // the line's side takes the rest, so it is raised to what its line needs and never cut. In a short room the other
  // side keeps what it is owed. Only where the room is more than the line can take with its opening panes at their least
  // sizes (`cap`: a split no ratio decides above handed it more), the other side takes the rest: no opening pane is
  // drawn above its least size.
  const room = Math.max(0, extent - gutter);
  const line = px((ya ? a : b).need);
  const owed = px((ya ? b : a).need);
  const most = cap ? Math.max(line, cap(ya ? tree.a : tree.b)) : Infinity;
  const other = Math.max(Math.min(stored[ya ? 1 : 0], room - line), Math.min(owed, room), room - most);
  return ((ya ? room - other : other) + gutter / 2) / extent;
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

/** Throws where a split tree's fold reaches a function that lays the tree out without it. */
export function refuseFold(options: object, name: string): void {
  if ("fold" in options) throw new Error(`${name} does not fold a split tree: use layoutSplitTree`);
}

interface Ctx<K> {
  readonly options: AimedSplitOptions<K>;
  readonly gap: number;
  readonly handle: number;
  readonly panes: Map<K, Rect>;
  /** Where the geometry of the named splits goes; null for `layoutSplit`, which reports panes only and builds none. */
  readonly splits: Map<string, SplitGeometry> | null;
  /** Where each decided split's ratio in effect goes, by node; null unless asked (`laySplitTree`). */
  readonly ratios: Map<Split<K>, number> | null;
  /** Where each split decided in a short room goes (its stored ratio was read there); null unless asked. */
  readonly short: Set<Split<K>> | null;
  /** The host's answers and the needs, for this layout. */
  readonly needs: Needs<K>;
  /** The needs under the aim's floors (`AimedSplitOptions`); null with no aim. */
  readonly aim: Needs<K> | null;
}

/** A node that splits its rect in two. @internal */
export type Branch<K> = Exclude<Split<K>, { readonly pane: K }>;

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
    const net = !led && this.floor(split.a, axis, split).net !== false && this.floor(split.b, axis, split).net !== false;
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

/**
 * The rect of every pane of `tree` in `area`. Each split's gutter is its gap (its own `gap`, else `options.gap`) plus
 * `options.handle`. A split's `ratio` is clamped to 0..1 (one that is not finite is 0.5), and the middle of the gutter
 * sits at `extent * ratio`: the first side is `extent * ratio` less half the gutter, the second starts half a gutter
 * past it and is the rest less half the gutter. No size is ever negative: a side too short for half the gutter is 0
 * along the axis, and the second side of a split with no room may then start up to half a gutter past the rect's end.
 * At ratio 0.5 both sides are equal: that is the gap rule, for a split with no floors and no fixed length.
 * `options.floor`, `fixed` and `fixedAcross` (see `SplitOptions`) read the host's minimums and fixed lengths, and each
 * split is then decided by `decideSplit`: with them every pane lies inside the area, at every size (a split under
 * its gutter lays both sides at no size, the second at its end). A negative or non-finite `gap` or `handle` is 0. The area is taken as given:
 * with a negative width or height every length along that axis is 0 and a pane's size across it is copied as it
 * is, so pass an area with no negative side.
 */
export function layoutSplit<K>(tree: Split<K> | null, area: Rect, options: SplitOptions<K> = {}): Map<K, Rect> {
  refuseFold(options, "layoutSplit");
  const gap = px(options.gap);
  const handle = px(options.handle);
  const ctx: Ctx<K> = { options, gap, handle, panes: new Map(), splits: null, ratios: null, short: null, needs: new Needs(options, gap, handle, tree), aim: null };
  lay(tree, area, ctx, false);
  return ctx.panes;
}

/**
 * The split tree laid out with no fold: `layoutSplit` and the geometry of every split that has an `id` (`layoutSplitTree`
 * without `fold`). `ratios`, when given, takes each decided split's ratio in effect, by node; `short` each split decided
 * in a short room. With an aim (`AimedSplitOptions`), a change's solve. `whole`: the tree `min` is asked for, where
 * `tree` is a part of it laid out on its own (default `tree`). Internal.
 */
export function laySplitTree<K>(
  tree: Split<K> | null,
  area: Rect,
  options: AimedSplitOptions<K>,
  ratios: Map<Split<K>, number> | null = null,
  short: Set<Split<K>> | null = null,
  whole: Split<K> | null = tree,
): { panes: Map<K, Rect>; splits: Map<string, SplitGeometry> } {
  const splits = new Map<string, SplitGeometry>();
  const gap = px(options.gap);
  const handle = px(options.handle);
  const ctx: Ctx<K> = { options, gap, handle, panes: new Map(), splits, ratios, short, needs: new Needs(options, gap, handle, whole), aim: aimNeeds(options, whole) };
  lay(tree, area, ctx, false);
  return { panes: ctx.panes, splits };
}

/** The strip `gutter` wide centered on `mid` across `box`, clipped to it. */
function strip(box: Rect, x: boolean, mid: number, gutter: number): Rect {
  const lo = Math.max(x ? box.x : box.y, mid - gutter / 2);
  const hi = Math.min(x ? box.x + box.width : box.y + box.height, mid + gutter / 2);
  const length = Math.max(0, hi - lo);
  return x ? { x: lo, y: box.y, width: length, height: box.height } : { x: box.x, y: lo, width: box.width, height: length };
}

/** A split that lays its panes out flat as master and stack: the gap only, never the handle. */
function layMaster<K>(tree: Extract<Split<K>, { a: unknown }>, master: MasterOptions, area: Rect, ctx: Ctx<K>, owned: boolean): void {
  const gap = tree.gap === undefined ? ctx.gap : px(tree.gap);
  const panes = panesOf(tree);
  const ratio = masterRatio(tree.ratio);
  const side = master.side ?? "left";
  // Only the count and side come from `master`: the ratio and gap are the split's own.
  for (const [pane, r] of masterStack(panes, area, { gap, ratio, count: master.count, side })) ctx.panes.set(pane, r);
  if (tree.id === undefined || ctx.splits === null) return;
  const x = side === "left" || side === "right";
  const stacked = panes.length > masterCount(master.count, panes.length);
  const room = Math.max(0, (x ? area.width : area.height) - gap);
  const first = side === "left" || side === "top" ? room * ratio : room * (1 - ratio);
  const mid = (x ? area.x : area.y) + first + gap / 2;
  ctx.splits.set(tree.id, { rect: owned ? area : { ...area }, axis: x ? "x" : "y", ratio, divider: stacked ? strip(area, x, mid, gap) : null, step: "ratio", needs: null, caps: null });
}

/**
 * Each side of `tree` (a split along `axis`, whose length across is `cross`) across it: a child with a fixed length
 * shorter than the cross extent takes it from the start; the others, and a longer one, take the whole cross extent.
 * @internal
 */
export function acrossOf<K>(tree: Branch<K>, axis: Axis, cross: number, options: SplitOptions<K>): readonly [number, number] {
  const lenA = options.fixedAcross?.(tree.a, axis);
  const lenB = options.fixedAcross?.(tree.b, axis);
  const acrossA = usable(lenA) && lenA < cross ? lenA : cross;
  const acrossB = usable(lenB) && lenB < cross ? lenB : cross;
  return [acrossA, acrossB];
}

/**
 * Each side of `tree`, a split along `axis`, as its decision reads it: its fixed length, and with floors its need and
 * its net (a kept side has none); with `min`, where a fixed length that is not kept may decide the split, its least
 * size; with `max`, on a split with an axis, its cap. @internal
 */
export function sidesOf<K>(tree: Branch<K>, axis: Axis, ctx: { readonly options: SplitOptions<K>; readonly needs: Needs<K> }): readonly [SplitSide, SplitSide] {
  const pinned = !!ctx.options.min && [tree.a, tree.b].some((c) => usable(ctx.needs.fixed(c, axis)?.length));
  const hasMax = !!ctx.options.max && tree.axis !== undefined;
  const sideOf = (child: Split<K>): SplitSide => {
    const fixed = ctx.needs.fixed(child, axis);
    const sideLeast = pinned ? { least: ctx.needs.least(child, axis, tree) } : {};
    const sideMax = hasMax ? { max: ctx.needs.cap(child, axis, tree) } : {};
    if (!ctx.options.floor) return { fixed, ...sideLeast, ...sideMax };
    const kept = !!fixed?.keep && usable(fixed.length);
    return { fixed, need: ctx.needs.side(child, axis, tree), net: kept || ctx.needs.floor(child, axis, tree).net !== false, ...sideLeast, ...sideMax };
  };
  return [sideOf(tree.a), sideOf(tree.b)];
}

/** The boxes of a split's two sides in `area`, as `d` decides it along `axis`, each its own length `across`. @internal */
export function sideBoxes(area: Rect, axis: Axis, gutter: number, d: SplitDecision, across: readonly [number, number]): readonly [Rect, Rect] {
  const x = axis === "x";
  const extent = x ? area.width : area.height;
  const origin = x ? area.x : area.y;
  // The second side starts after the first and the gutter; under the gap rule, half a gutter past the ratio's middle.
  const startB = d.step === "no-room" ? origin + Math.max(0, extent) : d.step === "ratio" ? origin + extent * d.ratio + gutter / 2 : origin + d.a + gutter;
  return x
    ? [
        { x: area.x, y: area.y, width: d.a, height: across[0] },
        { x: startB, y: area.y, width: d.b, height: across[1] },
      ]
    : [
        { x: area.x, y: area.y, width: across[0], height: d.a },
        { x: area.x, y: startB, width: across[1], height: d.b },
      ];
}

/**
 * Lays `tree` out in `area`. `owned` says `area` is a rect this layout made itself (a split's child), so a pane or a
 * split may keep it as its own; the caller's rect (the root) is copied, never kept.
 */
function lay<K>(tree: Split<K> | null, area: Rect, ctx: Ctx<K>, owned: boolean): void {
  if (!tree) return;
  if ("pane" in tree) {
    ctx.panes.set(tree.pane, owned ? area : { ...area });
    return;
  }
  if (tree.master) {
    layMaster(tree, tree.master, area, ctx, owned);
    return;
  }
  const axis = tree.axis ?? (area.width >= area.height ? "x" : "y");
  const x = axis === "x";
  const extent = x ? area.width : area.height;
  const origin = x ? area.x : area.y;
  const cross = x ? area.height : area.width;
  const gutter = ctx.needs.gutter(tree);
  const across = acrossOf(tree, axis, cross, ctx.options);

  // An expand's solve: the sides that hold the opening line along this split, and what the line needs of them.
  const yieldsAlong = ctx.options.aim?.yields;
  const yields = yieldsAlong ? (child: Split<K>): boolean => yieldsAlong(child, axis) : undefined;
  const aimSide = (c: Split<K>, ax: Axis, s: Split<K>): number => ctx.aim!.side(c, ax, s);
  const least = ctx.options.aim?.least ?? (yields && ctx.options.min ? (child: Split<K>): number => ctx.needs.leastOn(child, axis, tree, yields, aimSide) : undefined);
  // The most the opening line can take in a side holding it, its sides at what the stored layout gives them at most.
  const cap = ctx.options.aim?.cap ?? (yields && ctx.options.min ? (child: Split<K>): number => ctx.needs.capOn(child, axis, tree, yields, (s) => ctx.options.aim?.stored?.get(s)) : undefined);
  // A split no ratio decides is decided as the next layout decides it, so an expand's solve changes nothing there.
  const [a, b] = sidesOf(tree, axis, ctx);
  const sideCaps: readonly [number, number] | null = a.max !== undefined && b.max !== undefined ? [a.max, b.max] : null;
  let d = decideSplit(extent, gutter, tree.ratio, a, b);
  // A change's solve: where the class reads the ratio, the ratio the aim chooses, drawn as this class draws it.
  // A split with no room past its gutter draws both sides at 0 whatever its ratio: it reads none. An aim chooses none
  // there and it is no short room, so a change writes no ratio on it: a ratio a person set stays as set.
  const roomless = !(extent - gutter > 0);
  const aimed = roomless ? null : aimedRatio(ctx.aim, d, tree, axis, extent, gutter, yields, least, ctx.options.aim?.stored?.get(tree), cap, sideCaps);
  if (aimed !== null) {
    const before = d;
    d = decideSplit(extent, gutter, aimed, a, b);
    // No-ratchet guard: only record a write when host decideSplit actually changes (or in a short room, where checkWrite
    // requires every squeezed split to carry the solve's ratio), so unrelated changes never overwrite unaffected capped splits.
    if (d.step === "squeezed" || !(Math.abs(d.ratio - before.ratio) <= 1e-9)) ctx.options.aim!.read.add(tree);
  }
  ctx.options.sides?.set(tree, [d.a, d.b]);
  ctx.ratios?.set(tree, d.ratio);
  if (d.step === "squeezed" && !roomless) ctx.short?.add(tree);
  // The geometry is built only for a named split and only when the caller asked for it (`layoutSplitTree`).
  if (tree.id !== undefined && ctx.splits !== null) {
    const divider = d.divider ? strip(area, x, origin + extent * d.ratio, gutter) : null;
    const needs: readonly [number, number] | null = ctx.options.floor ? [a.need!, b.need!] : null;
    const caps: readonly [number, number] | null = sideCaps !== null && (sideCaps[0] < Infinity || sideCaps[1] < Infinity) ? sideCaps : null;
    ctx.splits.set(tree.id, { rect: owned ? area : { ...area }, axis, ratio: d.ratio, divider, step: d.step, needs, caps });
  }
  const [boxA, boxB] = sideBoxes(area, axis, gutter, d, across);
  lay(tree.a, boxA, ctx, true);
  lay(tree.b, boxB, ctx, true);
}
