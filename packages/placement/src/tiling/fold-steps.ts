/**
 * The steps of a folding split tree and the count rule that judges a split with them. Internal: the fold's layout
 * reads them; nothing here is exported from an entry.
 *
 * A **step** of a subtree along an axis is one way it can be laid out with folding on: the least length at which it
 * keeps `panes` panes open, each on its fold floor, whichever side of every fold in it is shown. A subtree's steps
 * are a **frontier**: lengths and counts both strictly increase. The **count rule** keeps a split with the pair of its
 * sides' steps that fits and keeps the most panes, and folds it only where folding keeps strictly more, or no pair
 * fits.
 *
 * Words: a tiling **fold** shows one side of a split and draws the other as a **spine**, a thin strip on the edge it
 * sits on; a **rail** is a box edge already holding a spine, where a spine inside joins it at no cost.
 */
import type { Axis, Side } from "../side";
import type { SplitFold } from "./fold";
import type { SplitOptions } from "./layout";
import { panesOf, type Split } from "./split";

/** One way a subtree can be laid out along an axis with folding on: its least length that keeps `panes` open. */
export interface FoldStep {
  readonly length: number;
  readonly panes: number;
}

/**
 * Which of a subtree's ways its steps count: `"any"`; `"folded"`, only the ways where the subtree's own split folds;
 * `"open-side"`, a fold's open side, laid out afresh in the whole open box, so its own pin does not apply.
 */
export type FoldForm = "any" | "folded" | "open-side";

/** The pair of steps a kept split keeps: each side's length along the split, and the panes they keep together. */
export interface FoldKept {
  readonly panes: number;
  readonly a: number;
  readonly b: number;
}

type Branch<K> = Exclude<Split<K>, { readonly pane: K }>;

/** Lengths this close are one. */
const FIT = 1e-6;

const NO_RAILS: ReadonlySet<Side> = new Set<Side>();

const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

const otherAxis = (axis: Axis): Axis => (axis === "x" ? "y" : "x");

/** Whether `node` counts as one pane: a `{ pane }` node, or a master split (laid out flat, never folded). */
const isPane = <K>(node: Split<K>): boolean => "pane" in node || node.master !== undefined;

/** The edges a split's two sides sit on: `a`'s, then `b`'s. */
const sideEdges = (axis: Axis): readonly [Side, Side] => (axis === "x" ? ["left", "right"] : ["top", "bottom"]);

/** `rails` cut to `edge`: the one rail a side sitting on that edge touches. */
const railOn = (rails: ReadonlySet<Side>, edge: Side): ReadonlySet<Side> => (rails.has(edge) ? new Set<Side>([edge]) : NO_RAILS);

/** Only the steps that gain a pane: lengths and counts both strictly increase. */
function stepFrontier(steps: readonly FoldStep[]): FoldStep[] {
  const sorted = [...steps].sort((p, q) => p.length - q.length || q.panes - p.panes);
  const out: FoldStep[] = [];
  for (const step of sorted) {
    const last = out[out.length - 1];
    if (last === undefined || step.panes > last.panes) out.push(step);
  }
  return out;
}

/** The least length among `steps` that keeps at least `panes` open, or Infinity. */
function leastLengthFor(steps: readonly FoldStep[], panes: number): number {
  for (const step of steps) if (step.panes >= panes) return step.length;
  return Infinity;
}

/**
 * The least length among `steps` that keeps as many panes as the most any step no longer than `length` keeps: what a
 * side counted at `length` needs at least. `length` itself where no step fits.
 */
export function leastKeeping(steps: readonly FoldStep[], length: number): number {
  let panes = -1;
  for (const step of steps) if (step.length <= length + FIT) panes = Math.max(panes, step.panes);
  if (panes < 0) return length;
  let least = length;
  for (const step of steps) if (step.panes >= panes) least = Math.min(least, step.length);
  return least;
}

/**
 * A kept split's pair: of the pairs of side steps that fit `extent` less `gutter`, the one with the most panes, and of
 * those the one whose range holds `middle` (the first side's length at the split's middle) nearest, so no stored ratio
 * chooses it. Null where no pair fits.
 */
export function bestKeptPair(a: readonly FoldStep[], b: readonly FoldStep[], extent: number, gutter: number, middle: number): FoldKept | null {
  const room = Math.max(0, extent - gutter) + FIT;
  let best: { panes: number; move: number; a: number; b: number } | null = null;
  for (const x of a) {
    for (const y of b) {
      if (x.length + y.length > room && x.length + y.length > 0) continue;
      const high = extent - gutter - y.length;
      const move = middle < x.length ? x.length - middle : middle > high ? middle - high : 0;
      const panes = x.panes + y.panes;
      if (best === null || panes > best.panes || (panes === best.panes && move < best.move - FIT)) best = { panes, move, a: x.length, b: y.length };
    }
  }
  return best === null ? null : { panes: best.panes, a: best.a, b: best.b };
}

/** The most panes a split keeps folded at `extent`, from its `"folded"` steps; -1 where none fits. */
function foldedPanesAt(folded: readonly FoldStep[], extent: number): number {
  let panes = -1;
  for (const step of folded) if (step.length <= extent + FIT) panes = Math.max(panes, step.panes);
  return panes;
}

/**
 * The count rule for a split at `extent` along its axis: kept with the pair `bestKeptPair` takes, unless folding (its
 * `"folded"` steps) keeps strictly more panes, or no pair fits. A tie stays open.
 */
export function countRule(
  a: readonly FoldStep[],
  b: readonly FoldStep[],
  folded: readonly FoldStep[],
  extent: number,
  gutter: number,
  middle: number,
): "fold" | FoldKept {
  const kept = bestKeptPair(a, b, extent, gutter, middle);
  if (kept === null) return "fold";
  return foldedPanesAt(folded, extent) > kept.panes ? "fold" : kept;
}

// ---------------------------------------------------------------- the memo

/** Step lists by node, then by the rest of a call; and whether a node holds a pin inside, by node and axis. */
interface StepMemo {
  readonly steps: WeakMap<object, Map<string, readonly FoldStep[]>>;
  readonly pinned: WeakMap<object, Map<Axis, boolean>>;
}

/** A host's answers by identity, one level each: `floor`, `weight`, `fixed`, then `fixedAcross` to the lengths. */
type ByAnswer = WeakMap<object, ByAnswer | Map<string, StepMemo>>;

/**
 * By the host's `floor`, then `weight`, `fixed` and `fixedAcross` (by identity, a level each, so an answer the host
 * drops frees what it keyed), then the lengths (gap, handle, spine).
 */
const MEMOS: ByAnswer = new WeakMap();

/** Stands for an answer the host does not give. */
const ABSENT = {};

/** A number per object, for keys: a node, given on first use and kept while the object lives. */
const IDS = new WeakMap<object, number>();
let nextId = 0;
const idOf = (o: object | undefined): string => {
  if (o === undefined) return "-";
  let id = IDS.get(o);
  if (id === undefined) IDS.set(o, (id = nextId++));
  return String(id);
};

/** Whether a split under a node, the node included, runs across an axis (a master split holds none): by node and axis. */
const ACROSS = new WeakMap<object, Map<Axis, boolean>>();

function memoOf<K>(options: SplitOptions<K>, fold: SplitFold<K>): StepMemo {
  let level = MEMOS;
  for (const answer of [fold.floor, fold.weight, options.fixed]) {
    let next = level.get(answer ?? ABSENT) as ByAnswer | undefined;
    if (next === undefined) level.set(answer ?? ABSENT, (next = new WeakMap()));
    level = next;
  }
  let byLengths = level.get(options.fixedAcross ?? ABSENT) as Map<string, StepMemo> | undefined;
  if (byLengths === undefined) level.set(options.fixedAcross ?? ABSENT, (byLengths = new Map<string, StepMemo>()));
  const key = `${px(options.gap)}|${px(options.handle)}|${px(fold.spine)}`;
  let memo = byLengths.get(key);
  if (memo === undefined) byLengths.set(key, (memo = { steps: new WeakMap(), pinned: new WeakMap() }));
  return memo;
}

// ---------------------------------------------------------------- the steps

/**
 * The steps of one folding split tree, as its host answers for it. Made for a tree; answers from a memo shared by every
 * tree with the same `fold.floor`, `fold.weight`, `fixed` and `fixedAcross` (by identity) and the same gap, handle and
 * spine, so a host that keeps those and its unchanged subtrees the same objects counts each subtree once. Nothing in it
 * reads `fold.order`: what folds never depends on which pane is kept open first. Trees are taken as never changed in
 * place.
 *
 * Every split outside a master split needs an `axis`: a split with none divides along its box's longer side, which a
 * count made bottom-up cannot know.
 */
export class FoldSteps<K> {
  private readonly options: SplitOptions<K>;
  private readonly fold: SplitFold<K>;
  private readonly memo: StepMemo;
  private readonly parents = new Map<Split<K>, Branch<K>>();

  constructor(tree: Split<K>, options: SplitOptions<K>, fold: SplitFold<K>) {
    this.options = options;
    this.fold = fold;
    this.memo = memoOf(options, fold);
    const walk = (node: Split<K>): void => {
      if (isPane(node) || "pane" in node) return;
      if (node.axis === undefined) throw new Error("a folding split tree needs an axis on every split outside a master split");
      for (const child of [node.a, node.b]) {
        this.parents.set(child, node);
        walk(child);
      }
    };
    walk(tree);
  }

  /** A split's gutter: its own gap, else the layout's, plus the handle. */
  gutter(split: Branch<K>): number {
    return (split.gap === undefined ? px(this.options.gap) : px(split.gap)) + px(this.options.handle);
  }

  /** What a fold takes from its open side where its spine joins no rail: the spine and the split's gap. */
  spineCost(split: Branch<K>): number {
    return px(this.fold.spine) + (split.gap === undefined ? px(this.options.gap) : px(split.gap));
  }

  /** A pane's fold floor along `axis` at `boundary`: the host's, and at least 1 px. */
  floor(node: Split<K>, axis: Axis, boundary: Split<K> | null): number {
    const v = this.fold.floor(node, axis, boundary);
    return v > 1 ? v : 1;
  }

  /** What a pane counts: its weight, a master split the sum of its panes'. */
  weight(node: Split<K>): number {
    const of = (pane: K): number => this.fold.weight?.(pane) ?? 1;
    if ("pane" in node) return of(node.pane);
    return panesOf(node).reduce((n, pane) => n + of(pane), 0);
  }

  /**
   * A node's pin along `axis`, as the fold counts it: its fixed length along its parent split (`fixed`) where that split
   * runs along `axis`, else its length across it (`fixedAcross`); only at 1 px or more. The root has none.
   */
  pin(node: Split<K>, axis: Axis): number | null {
    const parent = this.parents.get(node);
    if (parent === undefined) return null;
    const length = parent.axis === axis ? this.options.fixed?.(node, axis)?.length : this.options.fixedAcross?.(node, parent.axis!);
    return length !== undefined && Number.isFinite(length) && length >= 1 ? length : null;
  }

  /**
   * The steps of `node` along `axis`, measured at `boundary` (the nearest split above it along `axis`; null: none is
   * counted). `rails`: the edges where the node's box sits against an open rail, where a spine joins that rail and costs
   * nothing. `form`: see `FoldForm`. `cross`: the most the judged box measures across `axis` (a node inside pinned across
   * shorter than it doesn't span the box, so no rail on that length reaches it). `counted`: the length the node is
   * counted at across `axis`, read where a split across is judged at it; Infinity counts every split across kept.
   *
   * - A pane: one step, its floor and its weight.
   * - A split pinned along `axis`: its own steps up to the pin; one pinned shorter than its least step, that step.
   * - A split across `axis`: in the form its own count rule gives it at `counted`, inside which splits back along
   *   `axis` are counted kept (depth one). Kept: its sides side by side, each counted across at its share. Folded: for
   *   each count up to the smaller of its sides' most, the larger of their least lengths, each side counted across at
   *   the length less the spine where it joins no rail.
   * - A split along `axis`, kept: each pair of its sides' steps, the lengths plus its gutter, the panes added; a side
   *   keeps a rail only on the edge it touches, and is counted across at its pin where that is shorter. Folded: for each
   *   count from 0 up to the smaller of its sides' most, the larger of the two sides' least lengths, each side with its
   *   spine's cost (none where the spine's edge is a rail).
   */
  steps(
    node: Split<K>,
    axis: Axis,
    boundary: Split<K> | null,
    rails: ReadonlySet<Side>,
    form: FoldForm = "any",
    cross: number = Infinity,
    counted: number = Infinity,
  ): readonly FoldStep[] {
    // A node pinned across shorter than the box it sits in is drawn short of the rail: no spine in it joins the rail.
    const acrossPin = form === "any" && rails.size > 0 ? this.pin(node, otherAxis(axis)) : null;
    const reach = acrossPin !== null && acrossPin < cross - FIT ? NO_RAILS : rails;
    // The length across is read only where a split across can be judged at it; the bound across only by a split along.
    const at = this.holdsSplitAcross(node, axis) ? Math.max(0, counted) : Infinity;
    const pane = isPane(node);
    const bound = !pane && (node as Branch<K>).axis === axis ? String(cross) : "";
    const parent = this.parents.get(node)?.axis ?? "";
    const key = pane ? `${axis}|${idOf(boundary ?? undefined)}` : `${axis}|${idOf(boundary ?? undefined)}|${[...reach].sort().join(",")}|${form}|${bound}|${at}|${parent}`;
    let byKey = this.memo.steps.get(node);
    const known = byKey?.get(key);
    if (known !== undefined) return known;
    const steps = this.build(node, axis, boundary, reach, form, cross, at);
    if (byKey === undefined) this.memo.steps.set(node, (byKey = new Map<string, readonly FoldStep[]>()));
    byKey.set(key, steps);
    return steps;
  }

  private build(node: Split<K>, axis: Axis, boundary: Split<K> | null, rails: ReadonlySet<Side>, form: FoldForm, cross: number, counted: number): readonly FoldStep[] {
    if (isPane(node) || "pane" in node) return [{ length: this.floor(node, axis, boundary), panes: this.weight(node) }];
    const pin = this.pin(node, axis);
    if (pin !== null && form === "any") {
      const within = this.steps(node, axis, boundary, rails, "open-side", cross, counted);
      const fitting = within.filter((step) => step.length <= pin);
      return fitting.length > 0 ? fitting : within.slice(0, 1);
    }
    if (node.axis !== axis) return this.acrossSteps(node, axis, boundary, rails, counted);
    const [aEdge, bEdge] = sideEdges(axis);
    const out: FoldStep[] = [];
    if (form !== "folded") {
      // Each side spans the split across: counted at the split's length across, or at its pin there where shorter.
      const acrossOf = (side: Split<K>): number => {
        const p = Number.isFinite(counted) ? this.pin(side, otherAxis(axis)) : null;
        return p === null ? counted : Math.min(p, counted);
      };
      const a = this.steps(node.a, axis, node, railOn(rails, aEdge), "any", cross, acrossOf(node.a));
      const b = this.steps(node.b, axis, node, railOn(rails, bEdge), "any", cross, acrossOf(node.b));
      const gutter = this.gutter(node);
      for (const x of a) for (const y of b) out.push({ length: x.length + gutter + y.length, panes: x.panes + y.panes });
    }
    const shown = (side: "a" | "b"): FoldStep[] => {
      const openEdge = side === "a" ? aEdge : bEdge;
      const spineEdge = side === "a" ? bEdge : aEdge;
      const cost = rails.has(spineEdge) ? 0 : this.spineCost(node);
      const openRails = new Set<Side>([...railOn(rails, openEdge), spineEdge]);
      return this.steps(node[side], axis, node, openRails, "open-side", cross, counted).map((step) => ({ length: step.length + cost, panes: step.panes }));
    };
    return stepFrontier([...out, ...foldedSteps(shown("a"), shown("b"))]);
  }

  /**
   * The steps along `axis` of `node`, a split across it, in the form its own count rule gives it at `length` (its
   * length along its own axis). Its own steps are counted with no length across them: depth one.
   */
  private acrossSteps(node: Branch<K>, axis: Axis, boundary: Split<K> | null, rails: ReadonlySet<Side>, length: number): readonly FoldStep[] {
    if (!Number.isFinite(length)) return besideSteps(this.steps(node.a, axis, boundary, NO_RAILS), this.steps(node.b, axis, boundary, NO_RAILS));
    const own = otherAxis(axis);
    const [aEdge, bEdge] = sideEdges(own);
    const ownRails = new Set<Side>([...railOn(rails, aEdge), ...railOn(rails, bEdge)]);
    const aOwn = this.steps(node.a, own, node, railOn(rails, aEdge));
    const bOwn = this.steps(node.b, own, node, railOn(rails, bEdge));
    const gutter = this.gutter(node);
    // At its all-open need or longer it keeps every pane, and each side at least its own all-open need, and so on
    // down: the same steps as with no length across, unless a pin along its axis inside cuts a side shorter.
    const allOpen = (aOwn[aOwn.length - 1]?.length ?? 0) + gutter + (bOwn[bOwn.length - 1]?.length ?? 0);
    if (length + FIT >= allOpen && !this.pinnedInside(node, own)) return this.acrossSteps(node, axis, boundary, rails, Infinity);
    const judged = countRule(aOwn, bOwn, this.steps(node, own, null, ownRails, "folded"), length, gutter, length / 2 - gutter / 2);
    // A side spans the split along `axis` but not its rails there; it touches the rail on its own edge, unless pinned
    // along `axis`, where it may fall short of it.
    const sideRails = (side: Split<K>, edges: ReadonlySet<Side>): ReadonlySet<Side> => (this.pin(side, axis) === null ? edges : NO_RAILS);
    if (judged !== "fold") {
      const room = Math.max(0, length - gutter);
      const aLength = Math.max(0, room - leastKeeping(bOwn, judged.b));
      const bLength = Math.max(0, room - leastKeeping(aOwn, aLength));
      return besideSteps(
        this.steps(node.a, axis, boundary, sideRails(node.a, railOn(rails, aEdge)), "any", Infinity, aLength),
        this.steps(node.b, axis, boundary, sideRails(node.b, railOn(rails, bEdge)), "any", Infinity, bLength),
      );
    }
    const shown = (side: "a" | "b"): readonly FoldStep[] => {
      const openEdge = side === "a" ? aEdge : bEdge;
      const spineEdge = side === "a" ? bEdge : aEdge;
      const open = Math.max(0, length - (rails.has(spineEdge) ? 0 : this.spineCost(node)));
      const openRails = new Set<Side>([...railOn(rails, openEdge), spineEdge]);
      return this.steps(node[side], axis, boundary, sideRails(node[side], openRails), "open-side", Infinity, open);
    };
    return stepFrontier(foldedSteps(shown("a"), shown("b")));
  }

  /** Whether `node`'s subtree, `node` included, holds a split (not a master split) across `axis`. */
  private holdsSplitAcross(node: Split<K>, axis: Axis): boolean {
    if (isPane(node) || "pane" in node) return false;
    let byAxis = ACROSS.get(node);
    const known = byAxis?.get(axis);
    if (known !== undefined) return known;
    const value = node.axis !== axis || this.holdsSplitAcross(node.a, axis) || this.holdsSplitAcross(node.b, axis);
    if (byAxis === undefined) ACROSS.set(node, (byAxis = new Map<Axis, boolean>()));
    byAxis.set(axis, value);
    return value;
  }

  /** Whether a node strictly inside `node` is pinned along `axis`. */
  private pinnedInside(node: Split<K>, axis: Axis): boolean {
    if ("pane" in node) return false;
    let byAxis = this.memo.pinned.get(node);
    const known = byAxis?.get(axis);
    if (known !== undefined) return known;
    const pinnedIn = (child: Split<K>): boolean => this.pin(child, axis) !== null || this.pinnedInside(child, axis);
    const value = pinnedIn(node.a) || pinnedIn(node.b);
    if (byAxis === undefined) this.memo.pinned.set(node, (byAxis = new Map<Axis, boolean>()));
    byAxis.set(axis, value);
    return value;
  }
}

/** A fold's steps from its two sides each shown: for each count both can keep, the larger of their least lengths. */
function foldedSteps(a: readonly FoldStep[], b: readonly FoldStep[]): FoldStep[] {
  const most = Math.min(a[a.length - 1]?.panes ?? 0, b[b.length - 1]?.panes ?? 0);
  const out: FoldStep[] = [];
  for (let panes = 0; panes <= most; panes += 1) out.push({ length: Math.max(leastLengthFor(a, panes), leastLengthFor(b, panes)), panes });
  return out;
}

/** Each pair of `a` and `b` side by side across: the larger length, the panes added. */
const besideSteps = (a: readonly FoldStep[], b: readonly FoldStep[]): FoldStep[] =>
  stepFrontier(a.flatMap((x) => b.map((y) => ({ length: Math.max(x.length, y.length), panes: x.panes + y.panes }))));
