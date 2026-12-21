/**
 * Start ratios from what each pane asks for: `naturalRatios` walks a split tree once and gives each split the ratio at
 * which its panes get their natural sizes, or give up the same share of what they can give, and `splitLeast` measures the
 * least length a tree works at. A split's room is claimed in one order: need, least size, pin, natural size, spare. The
 * ordinary layout never reads a natural size: it reads the ratios back and draws what the solve gave. Pure.
 * See docs/placement.md, *Start ratios from natural sizes*.
 */
import type { Rect, Size } from "../geometry";
import type { Axis } from "../side";
import { NO_RAILS, planFold, type Decided, type OpenRails } from "./fold-plan";
import {
  acrossOf,
  askOnce,
  askOnceMax,
  leastOf,
  leastSize,
  Needs,
  refuseFold,
  sideBoxes,
  sidesOf,
  type Branch,
  type LeastSize,
  type SplitOptions,
} from "./layout";
import { alongFill, capFill, firstOfRoom, fixedFill, heldFill, longerFill, paneFill, type Fill } from "./spare";
import { panesOf, type Split } from "./split";
import { decideSplit, ratioBounds, ratioFitExtent, shareOf, type FixedLength, type SplitDecision, type SplitSide } from "./split-decision";
import type { FoldingSplitOptions } from "./tree-layout";

/**
 * What a pane asks for: the width and height, px, at which its content shows whole, measured in the same box as its
 * least size (`LeastSize`; a title bar and borders included in both or in neither). 0 asks for nothing and reads as the
 * least size, as does any size under it and any value that is not finite and above 0. Asked for the tree being laid
 * out, each pane once per call.
 */
export type NaturalSize<K> = (pane: K, tree: Split<K>) => Size;

/** What `naturalRatios` reads: the options the tree is laid out with, and what each pane asks for. */
export interface NaturalRatiosOptions<K> extends FoldingSplitOptions<K> {
  /** Each pane's least size: the same function a layout, a change and a drag read. */
  readonly min: LeastSize<K>;
  readonly natural: NaturalSize<K>;
  /** Whether a pane takes spare room along `axis`. Default: no pane does. Not read for a pane with a fixed length there. */
  readonly grows?: (pane: K, axis: Axis) => boolean;
}

/** What a side asks for along a split, each length at least the one before it (its need comes before them all). */
interface Claims {
  /** Base length before optional room growth: need, nested gutters, kept lengths, and folded spines. */
  readonly base: number;
  readonly least: number;
  /** The least with every pin under it held. */
  readonly pin: number;
  /** Its natural length (`start`), and what it takes of the spare. */
  readonly fill: Fill;
  /** Whether a pane under it asks for anything along the axis: one with no fixed length there that has a natural size or grows. */
  readonly asks: boolean;
  /** Flexible upper-cap weight for surplus beyond caps (0 for fixed/kept/fixed-across/gutters/master/unaxised; summed along, max across). */
  readonly flex: number;
}

/** A tree as its layout reads it: laid out plain, or as its fold decided it. */
interface Reading<K> {
  readonly root: Decided<K>;
  /** The need of `form` along `axis`, measured by `boundary`, the nearest split above it that runs along it. */
  readonly need: (form: Decided<K>, axis: Axis, boundary: Split<K>) => number;
  /** A pane's upper cap, asked as `need` is. */
  readonly cap: (form: Decided<K>, axis: Axis, boundary: Split<K>) => number;
  /** A kept split's two sides as its decision reads them. */
  readonly sides: (form: Extract<Decided<K>, { kind: "kept" }>, axis: Axis) => readonly [SplitSide, SplitSide];
  /** The boxes a kept split's sides are drawn in, at its stored ratio or at `solved`. */
  readonly boxes: (form: Extract<Decided<K>, { kind: "kept" }>, box: Rect, axis: Axis, solved: number | undefined) => readonly [Rect, Rect];
  /** A folded split's open side: its box, and the rails open next to it. */
  readonly openIn: (form: Extract<Decided<K>, { kind: "fold" }>, box: Rect, rails: OpenRails) => { readonly openRect: Rect; readonly openRails: OpenRails };
}

const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);
const usable = (f: FixedLength | undefined): f is FixedLength => f !== undefined && px(f.length) > 0;
const dimOf = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");

/** A split with no room past its gutter: both sides are 0 long. */
const ROOMLESS: SplitDecision = { a: 0, b: 0, ratio: 0.5, step: "no-room", divider: true };

/** The tree with nothing folded: a master split is one pane. */
const unfolded = <K>(node: Split<K>): Decided<K> =>
  "pane" in node || node.master ? { kind: "pane", node } : { kind: "kept", node, a: unfolded(node.a), b: unfolded(node.b) };

/** `tree` as the layout without a fold reads it. */
function plainReading<K>(tree: Split<K>, options: SplitOptions<K>, needs: Needs<K>): Reading<K> {
  const ctx = { options, needs };
  return {
    root: unfolded(tree),
    need: (form, axis, boundary) => (options.floor ? needs.of(form.node, axis, boundary) : 0),
    cap: (form, axis, boundary) => (options.max ? needs.capWithin(form.node, axis, boundary) : Infinity),
    sides: (form, axis) => sidesOf(form.node, axis, ctx),
    boxes: ({ node }, box, axis, solved) => {
      const [a, b] = sidesOf(node, axis, ctx);
      const gutter = needs.gutter(node);
      return sideBoxes(box, axis, gutter, decideSplit(box[dimOf(axis)], gutter, solved ?? node.ratio, a, b), acrossOf(node, axis, box[axis === "x" ? "height" : "width"], options));
    },
    openIn: (_form, box, rails) => ({ openRect: box, openRails: rails }),
  };
}

/** `tree` as the fold decided it in `area`: which splits fold is settled before a ratio or a natural size is read. */
function foldedReading<K>(tree: Split<K>, area: Rect, options: FoldingSplitOptions<K>, fold: NonNullable<FoldingSplitOptions<K>["fold"]>): Reading<K> {
  const plan = planFold(tree, area, options, fold);
  type Kept = Extract<Decided<K>, { kind: "kept" }>;
  const needsOf = ({ node, a, b }: Kept, axis: Axis): readonly [number, number] => [plan.chosenNeed(a, axis, node), plan.chosenNeed(b, axis, node)];
  const capsOf = ({ node, a, b }: Kept, axis: Axis): readonly [number, number] | undefined =>
    options.max ? [plan.sideCapOf(a, axis, node), plan.sideCapOf(b, axis, node)] : undefined;
  return {
    root: plan.root,
    need: plan.chosenNeed,
    cap: (form, axis, boundary) => (options.max ? plan.chosenCap(form, axis, boundary) : Infinity),
    sides: (form, axis) => {
      const needs = needsOf(form, axis);
      const caps = capsOf(form, axis);
      return [
        { ...plan.sideOf(form.node.a, form.node), need: needs[0], ...(caps ? { max: caps[0] } : {}) },
        { ...plan.sideOf(form.node.b, form.node), need: needs[1], ...(caps ? { max: caps[1] } : {}) },
      ];
    },
    boxes: (form, box, axis, solved) => {
      const needs = needsOf(form, axis);
      const laid = plan.layOutKept(form.node, box, needs[0], needs[1], capsOf(form, axis), false, solved);
      return [laid.a, laid.b];
    },
    openIn: (form, box, rails) => plan.openLayout(form.node, form.open, box, form.room, rails, -1),
  };
}

/**
 * The first side's length in a split a ratio decides, `extent` long with `gutter` between its sides: each claim in turn
 * is met in full while both sides' fit, and the first that doesn't fit is met by the same share on both sides. What is
 * left after the natural sizes is spare. Never outside the bounds the layout holds a ratio to, so the layout draws it.
 */
function firstLength(extent: number, gutter: number, a: SplitSide, b: SplitSide, claimsA: Claims, claimsB: Claims): number {
  const room = extent - gutter;
  const { nA, nB, effCapA, effCapB, net } = ratioBounds(extent, gutter, a, b);
  if (nA + nB > room) return shareOf(room, nA, nB);
  // Both sides at their caps with room left: share the surplus by flexible caps (falling back to the caps).
  if (effCapA + effCapB < room) {
    const surplus = room - effCapA - effCapB;
    const wA = claimsA.flex + claimsB.flex > 0 ? claimsA.flex : effCapA;
    const wB = claimsA.flex + claimsB.flex > 0 ? claimsB.flex : effCapB;
    return effCapA + shareOf(surplus, wA, wB);
  }
  const held = (length: number): number => Math.min(Math.max(length, nA, room - effCapB), room - nB, effCapA);
  const baseA = Math.max(nA, claimsA.base);
  const baseB = Math.max(nB, claimsB.base);
  if (baseA + baseB > room) return held(shareOf(room, baseA, baseB));
  let lowA = baseA;
  let lowB = baseB;
  for (const claim of [(c: Claims): number => c.least, (c: Claims): number => c.pin, (c: Claims): number => c.fill.start]) {
    const highA = Math.max(lowA, claim(claimsA));
    const highB = Math.max(lowB, claim(claimsB));
    if (highA + highB > room) return held(lowA + shareOf(room - lowA - lowB, highA - lowA, highB - lowB));
    lowA = highA;
    lowB = highB;
  }
  if (!net) return held(firstOfRoom(room, heldFill(lowA, [claimsA.fill]), heldFill(lowB, [claimsB.fill])));
  const fillA = heldFill(Math.max(px(a.need), claimsA.fill.start), [claimsA.fill]);
  const fillB = heldFill(Math.max(px(b.need), claimsB.fill.start), [claimsB.fill]);
  return held(firstOfRoom(room, fillA, fillB, gutter, true, Math.max(fillA.start, effCapA), Math.max(fillB.start, effCapB)));
}

/**
 * The least length `tree` works at along `axis`: every pane at its least size (`min`), a collapsed pane (a kept `fixed`
 * length) at its length, and the gutters. Along the axis the sides add up, across it the larger counts. A fixed length
 * that is not kept counts as its pane's least size, since such a pane gives way down to it. A master split and a split with
 * no axis count 0, and so does an empty tree. Not `splitNeed`, which reads the floors a layout holds, not the least
 * sizes. Throws on a `fold`.
 */
export function splitLeast<K>(tree: Split<K> | null, axis: Axis, options: SplitOptions<K> & { readonly min: LeastSize<K> }): number {
  refuseFold(options, "splitLeast");
  if (!tree) return 0;
  const min = askOnce(options.min);
  const needs = new Needs({ ...options, min }, px(options.gap), px(options.handle), tree);
  const least = (node: Split<K>): number => {
    if ("pane" in node) return leastOf(min, node.pane, tree)[dimOf(axis)];
    if (node.master || node.axis === undefined) return 0;
    if (node.axis !== axis) return Math.max(least(node.a), least(node.b));
    const side = (child: Split<K>): number => {
      const fixed = needs.fixed(child, axis);
      return usable(fixed) && fixed.keep ? fixed.length : least(child);
    };
    return side(node.a) + needs.gutter(node) + side(node.b);
  };
  return least(tree);
}

/**
 * The ratio of each split of `tree` at which its panes get what they ask for in `area`, by node: what a host writes into
 * its tree (`TilingTree.ratios`) for a first layout or a reset. Laid out with those ratios under the same options,
 * `layoutSplitTree` draws the solve.
 *
 * Each split's room is claimed in this order, both sides' claims in full before the next: each side's need (its floor, the
 * net), its least size, its pins, its natural size. Where a claim doesn't fit, both sides give up the same share of it.
 * What is left is spare: it goes to the panes that grow, shared by their natural sizes (equally where those are all 0),
 * each up to its `max`; then, or where none grows, to the others with no fixed length, the same way. So a pane that must
 * not stretch needs one beside it that grows.
 *
 * A split has no ratio in the map, and keeps its own, where:
 * - no ratio decides it: a collapsed side (a kept length), a master split, a split with no axis, a split a pin decides
 *   (but one in a short room, which reads its ratio, gets the one that shares the room by the needs);
 * - nothing under it asks: no pane with no fixed length has a natural size along its axis or grows there;
 * - it folds, or has no room past its gutter.
 *
 * With `fold`, what folds is decided first, as the layout decides it, and the splits it keeps are solved on the needs it
 * chose. A master split counts as one pane with no natural size, which grows where a pane in it does; so does a split with
 * no axis, which is laid out by its stored ratio. No other value in the map depends on a stored ratio.
 */
export function naturalRatios<K>(tree: Split<K> | null, area: Rect, options: NaturalRatiosOptions<K>): Map<Split<K>, number> {
  const ratios = new Map<Split<K>, number>();
  if (!tree) return ratios;
  const { natural, grows, fold, ...given } = options;
  const layout = { ...given, min: askOnce(options.min), ...(options.max ? { max: askOnceMax(options.max) } : {}) };
  const askNatural = askOnce(natural);
  const needs = new Needs(layout, px(layout.gap), px(layout.handle), tree);
  const reading = fold ? foldedReading(tree, area, layout, fold) : plainReading(tree, layout, needs);

  /** Whether a pane under `node` grows along `axis`, none with a fixed length there asked. */
  const growsIn = (node: Split<K>, axis: Axis): boolean => {
    if (!grows) return false;
    if ("pane" in node) return grows(node.pane, axis);
    if (node.master) return panesOf(node).some((pane) => grows(pane, axis));
    const runsAlong = node.axis === undefined || node.axis === axis;
    return [node.a, node.b].some((child) => !(runsAlong && usable(needs.fixed(child, axis))) && growsIn(child, axis));
  };

  const known = new Map<Decided<K>, Partial<Record<Axis, Claims>>>();
  /** What `form` claims along `axis` from what it holds; `boundary` is the nearest split above it along the axis. */
  const claimsOf = (form: Decided<K>, axis: Axis, boundary: Branch<K>): Claims => {
    const before = known.get(form);
    const found = before?.[axis] ?? measure(form, axis, boundary);
    known.set(form, { ...before, [axis]: found });
    return found;
  };

  const measure = (form: Decided<K>, axis: Axis, boundary: Branch<K>): Claims => {
    const need = reading.need(form, axis, boundary);
    /** The claims of what `form` holds, `parts`, raised to its own need. */
    const raised = (base: number, least: number, pin: number, start: number, parts: readonly Fill[], asks: boolean, flex: number): Claims => {
      const baseHere = Math.max(need, base);
      const leastHere = Math.max(baseHere, least);
      const pinHere = Math.max(leastHere, pin);
      return { base: baseHere, least: leastHere, pin: pinHere, fill: heldFill(Math.max(pinHere, start), parts), asks, flex };
    };
    if (form.kind === "pane") {
      const { node } = form;
      const takes = growsIn(node, axis);
      // A master split or one with no axis has no size along a split above it but its need.
      if (!("pane" in node)) return { base: need, least: need, pin: need, fill: paneFill(need, Infinity, takes), asks: takes, flex: 0 };
      const least = Math.max(need, leastOf(layout.min, node.pane, tree)[dimOf(axis)]);
      const asked = leastSize(askNatural(node.pane, tree))[dimOf(axis)];
      const cap = Math.max(least, reading.cap(form, axis, boundary));
      return { base: need, least, pin: least, fill: paneFill(Math.min(Math.max(least, asked), cap), cap, takes), asks: asked > 0 || takes, flex: Number.isFinite(cap) ? cap : 0 };
    }
    if (form.kind === "fold") {
      const { layout: open, decided } = form.sides[form.open];
      const alongIt = form.node.axis === axis;
      const inside = claimsOf(decided, axis, alongIt ? form.node : boundary);
      const taken = alongIt ? open.taken : 0;
      return raised(inside.base + taken, inside.least + taken, inside.pin + taken, inside.fill.start + taken, [longerFill(inside.fill, taken)], inside.asks, inside.flex);
    }
    const { node } = form;
    if (node.axis === undefined) {
      const takes = growsIn(node, axis);
      return { base: need, least: need, pin: need, fill: paneFill(need, Infinity, takes), asks: takes, flex: 0 };
    }
    if (node.axis !== axis) {
      const a = acrossClaims(form.a, axis, node, boundary);
      const b = acrossClaims(form.b, axis, node, boundary);
      return raised(Math.max(a.base, b.base), Math.max(a.least, b.least), Math.max(a.pin, b.pin), Math.max(a.fill.start, b.fill.start), [a.fill, b.fill], a.asks || b.asks, Math.max(a.flex, b.flex));
    }
    const [sideA, sideB] = reading.sides(form, axis);
    const a = sideClaims(form.a, axis, node, sideA.fixed);
    const b = sideClaims(form.b, axis, node, sideB.fixed);
    const gutter = needs.gutter(node);
    // Where a ratio decides it with its net on, the extent at which the net fits too, as its need has it.
    const net = sideA.need !== undefined && sideA.net !== false && sideB.net !== false && !usable(sideA.fixed) && !usable(sideB.fixed);
    const both = (lengthA: number, lengthB: number): number => ratioFitExtent(lengthA, lengthB, gutter, net, sideA.max, sideB.max);
    const capA = sideA.max === undefined ? Infinity : Math.max(a.fill.start, sideA.max);
    const capB = sideB.max === undefined ? Infinity : Math.max(b.fill.start, sideB.max);
    const along = alongFill(a.fill, b.fill, gutter, net, capA, capB);
    return raised(a.base + gutter + b.base, both(a.least, b.least), both(a.pin, b.pin), along.start, [along], a.asks || b.asks, a.flex + b.flex);
  };

  /** The claims of `child`, a direct child of `split` running across `axis`, bounded by `fixedAcross` when set. */
  const acrossClaims = (child: Decided<K>, axis: Axis, split: Branch<K>, boundary: Branch<K>): Claims => {
    const claims = claimsOf(child, axis, boundary);
    const limit = px(layout.fixedAcross?.(child.node, split.axis!));
    if (!(limit > 0)) return claims;
    return { ...claims, fill: capFill(claims.fill, Math.max(claims.pin, limit)), flex: 0 };
  };

  /** The claims of `child`, a direct child of `split`, which runs along `axis`: its fixed length first. */
  const sideClaims = (child: Decided<K>, axis: Axis, split: Branch<K>, fixed: FixedLength | undefined): Claims => {
    if (!usable(fixed)) return claimsOf(child, axis, split);
    // A pane, master split or unaxised split with a fixed length asks for nothing more; panes inside a split with an axis still ask inside it.
    const single = child.kind === "pane" || child.node.axis === undefined;
    const asks = !single && claimsOf(child, axis, split).asks;
    if (fixed.keep) return { base: fixed.length, least: fixed.length, pin: fixed.length, fill: fixedFill(fixed.length), asks, flex: 0 };
    const own = "pane" in child.node ? leastOf(layout.min, child.node.pane, tree)[dimOf(axis)] : single ? 0 : claimsOf(child, axis, split).least;
    const need = reading.need(child, axis, split);
    const base = single ? need : Math.max(need, claimsOf(child, axis, split).base);
    const least = Math.max(base, "pane" in child.node ? Math.min(own, fixed.length) : own);
    const pin = Math.max(least, fixed.length);
    return { base, least, pin, fill: fixedFill(pin), asks, flex: 0 };
  };

  /** The ratio of a kept split `extent` long along `axis`, or undefined where its own stands. */
  const ratioOf = (form: Extract<Decided<K>, { kind: "kept" }>, axis: Axis, extent: number): number | undefined => {
    const { node } = form;
    if (node.axis === undefined) return undefined;
    const [a, b] = reading.sides(form, axis);
    const claimsA = sideClaims(form.a, axis, node, a.fixed);
    const claimsB = sideClaims(form.b, axis, node, b.fixed);
    if (!claimsA.asks && !claimsB.asks) return undefined;
    const gutter = needs.gutter(node);
    const fixed = usable(a.fixed) || usable(b.fixed);
    // A fixed length decides its split, and the layout reads no ratio; but a pin in a short room, where it reads one.
    if (fixed && decideSplit(extent, gutter, undefined, a, b).step !== "squeezed") return undefined;
    const length = fixed ? shareOf(extent - gutter, px(a.need), px(b.need)) : firstLength(extent, gutter, a, b, claimsA, claimsB);
    return (length + gutter / 2) / extent;
  };

  /** Solves `form` in `box`, top-down: each split's sides are solved in the boxes the layout draws them in. */
  const solve = (form: Decided<K>, box: Rect, rails: OpenRails): void => {
    if (form.kind === "pane") return;
    if (form.kind === "fold") {
      const { openRect, openRails } = reading.openIn(form, box, rails);
      solve(form.sides[form.open].decided, openRect, openRails);
      return;
    }
    const { node } = form;
    const axis = node.axis ?? (box.width >= box.height ? "x" : "y");
    const extent = box[dimOf(axis)];
    const gutter = needs.gutter(node);
    const hasRoom = Number.isFinite(extent) && extent - gutter > 0;
    const ratio = hasRoom ? ratioOf(form, axis, extent) : undefined;
    if (ratio !== undefined) ratios.set(node, ratio);
    // With no room along it, a split still has its length across: what runs that way inside it is solved.
    const [boxA, boxB] = hasRoom ? reading.boxes(form, box, axis, ratio) : sideBoxes(box, axis, gutter, ROOMLESS, acrossOf(node, axis, box[axis === "x" ? "height" : "width"], layout));
    solve(form.a, boxA, rails);
    solve(form.b, boxB, rails);
  };
  solve(reading.root, area, NO_RAILS);
  return ratios;
}
