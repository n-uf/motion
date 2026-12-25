/**
 * The places of a tiling drag as zones: the five regions of each pane, the parts the adapter declares on it, and, on a run
 * neighbor of the subject, the sides that are no new arrangement. Internal: see ./index.
 */
import type { Rect } from "../../geometry";
import type { Axis, Side } from "../../side";
import { rectShape, type PlaceCandidates, type PlacementBasis, type PlacementContext, type PlaceTarget, type PlaceZone } from "../../solver";
import type { Branch } from "../layout";
import { PANE_SIDES, paneCenter, paneRegionShapes, type PaneCenter, type PaneRegionOptions } from "../regions";
import type { Split } from "../split";
import type { TilingTree } from "../tree";
import { axisOf, runOf } from "./arrangement";
import type { SplitPlace, SplitPlacementLayout, SplitZoneOptions } from "./types";

/** The most a run neighbor's home band takes of the pane along the run: the swap keeps the rest. */
const HOME_BAND_MAX = 0.25;

/** A run neighbor's swap across the run, a share of its extent there: each side strip is half the rest. */
export const NEIGHBOR_SWAP = 0.56;

/** What the zones read of the solver. */
export interface SplitZoneContext<T, K> extends PlacementContext<T, K, SplitPlacementLayout<K>> {
  readonly ops: TilingTree<T, K>;
  readonly still?: (pane: K) => boolean;
  readonly inSubject: (pane: K) => boolean;
  readonly arrangement: (tree: T) => string;
  /** The tree a swap or a side makes, whatever room it has (normalized), or null when refused before layout or withheld. */
  readonly changeOf: (place: Exclude<SplitPlace<K>, { kind: "join" }>) => T | null;
}

/** The sides gone on a run neighbor, the axis of its run, and the gone side whose insert gives the lift back (its band is home). */
interface Gone {
  readonly axis: Axis;
  readonly sides: readonly Side[];
  readonly facing: Side | null;
}

/**
 * A run neighbor's home band: the end of its center rectangle (which reaches the pane's edge on the gone `side`) on that
 * side, as deep as the pane's edge band there (`c`, the band the five regions give that side), and never more than
 * `HOME_BAND_MAX` of the pane along the run. Null when it has no depth.
 */
function homeBandOf(pane: Rect, c: PaneCenter, center: Rect, side: Side): Rect | null {
  const along = side === "top" || side === "bottom" ? pane.height : pane.width;
  const edgeBand = side === "top" ? c.top : side === "bottom" ? c.height - c.bottom : side === "left" ? c.left : c.width - c.right;
  const depth = Math.min(edgeBand, HOME_BAND_MAX * along);
  if (!(depth > 0) || center.width <= 0 || center.height <= 0) return null;
  if (side === "top") return { x: center.x, y: pane.y, width: center.width, height: depth };
  if (side === "bottom") return { x: center.x, y: pane.y + pane.height - depth, width: center.width, height: depth };
  if (side === "left") return { x: pane.x, y: center.y, width: depth, height: center.height };
  return { x: pane.x + pane.width - depth, y: center.y, width: depth, height: center.height };
}

/** The part of `r` inside `pane` (`r` itself where it is), or null when they are apart. */
function within(r: Rect, pane: Rect): Rect | null {
  const [x, y] = [Math.max(r.x, pane.x), Math.max(r.y, pane.y)];
  const [right, bottom] = [Math.min(r.x + r.width, pane.x + pane.width), Math.min(r.y + r.height, pane.y + pane.height)];
  if (x === r.x && y === r.y && right === r.x + r.width && bottom === r.y + r.height) return r;
  return right < x || bottom < y ? null : { x, y, width: right - x, height: bottom - y };
}

/** The run holding the pane `own` as a whole child, its axis, and where in it, or null. */
function runHolding<K>(node: Split<K>, own: K, layout: () => ReadonlyMap<K, Rect>): { readonly axis: Axis; readonly run: readonly Split<K>[]; readonly at: number } | null {
  if ("pane" in node) return null;
  if (node.master) return runHolding(node.a, own, layout) ?? runHolding(node.b, own, layout);
  const axis = axisOf(node as Branch<K>, layout);
  const run = runOf(node, axis, layout);
  const at = run.findIndex((e) => "pane" in e && e.pane === own);
  if (at >= 0) return { axis, run, at };
  for (const e of run) {
    const found = runHolding(e, own, layout);
    if (found) return found;
  }
  return null;
}

/**
 * The sides gone on each run neighbor of the subject (`own`, as the lift draws it), judged once on the lift tree: a pane
 * next to the subject as a whole child of one run, with the same bounds across the run (its rect, ±0.5 px). A side there
 * is gone when its insert gives the lift's arrangement (the side facing the subject: its band is home) or the swap's (the
 * far side, when the swap trades the two whole occupants). Only when the release leaves a slot: a torn tab has no run
 * neighbor.
 */
function goneSides<T, K>(ctx: SplitZoneContext<T, K>, own: K): ReadonlyMap<K, Gone> {
  const { ops, lift, home } = ctx;
  const out = new Map<K, Gone>();
  const split = ops.split(lift.state);
  const found = home && split ? runHolding(split, own, () => lift.layout.panes) : null;
  if (!home || !found) return out;
  const { axis, run, at } = found;
  const liftArrangement = ctx.arrangement(lift.state);
  const same = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;
  for (const [j, facing, far] of [
    [at - 1, axis === "x" ? "right" : "bottom", axis === "x" ? "left" : "top"],
    [at + 1, axis === "x" ? "left" : "top", axis === "x" ? "right" : "bottom"],
  ] as const) {
    const e = run[j];
    if (!e || !("pane" in e)) continue;
    const r = lift.layout.panes.get(e.pane);
    if (!r || (axis === "y" ? !same(r.x, home.x) || !same(r.width, home.width) : !same(r.y, home.y) || !same(r.height, home.height))) continue;
    const gives = (place: Exclude<SplitPlace<K>, { kind: "join" }>): string | null => {
      const tree = ctx.changeOf(place);
      return tree === null ? null : ctx.arrangement(tree);
    };
    const swap = gives({ kind: "swap", at: e.pane });
    const bySide = new Map(([facing, far] as const).map((side) => [side, gives({ kind: "beside", at: e.pane, side })]));
    const sides = ([facing, far] as const).filter((side) => {
      const arr = bySide.get(side);
      return arr !== null && (arr === liftArrangement || (swap !== null && arr === swap));
    });
    if (sides.length > 0) out.set(e.pane, { axis, sides, facing: bySide.get(facing) === liftArrangement ? facing : null });
  }
  return out;
}

/** Only the region options the zones read, whatever else a caller passes. */
function regionOptionsOf(given: SplitZoneOptions<unknown>["regions"] = {}): PaneRegionOptions {
  const { center, centerX, centerY, centerMin, pixelRatio } = given;
  return {
    ...(center !== undefined ? { center } : {}),
    ...(centerX !== undefined ? { centerX } : {}),
    ...(centerY !== undefined ? { centerY } : {}),
    ...(centerMin !== undefined ? { centerMin } : {}),
    ...(pixelRatio !== undefined ? { pixelRatio } : {}),
  };
}

/**
 * Every place of the drag on `basis`: per pane the basis draws (not the subject's own slot, not a still pane), a target
 * for each part and one for the body, and their zones: a part's slots, the part, a run neighbor's home band, then the five
 * regions. Each pane's zones are one group, so a refused one falls to its own pane's beneath it.
 */
export function splitCandidates<T, K>(ctx: SplitZoneContext<T, K>, basis: PlacementBasis, options: SplitZoneOptions<K>): PlaceCandidates<K, SplitPlace<K>> {
  const { ops, lift, base, home, subject, inSubject } = ctx;
  const key = options.key ?? String;
  const neighborSwap = options.neighborSwap ?? NEIGHBOR_SWAP;
  const regionOptions = regionOptionsOf(options.regions);
  const laid = basis === "lift" ? lift : base;
  const stackOf = (tree: T, pane: K) => ops.stackOf?.(tree, pane) ?? null;
  const drawnAs = (tree: T, pane: K): K => stackOf(tree, pane)?.active ?? pane;
  const own = drawnAs(lift.state, subject.kind === "pane" ? subject.pane : subject.stack.active);

  // Under a fold, the panes the base folds: one the lift draws open is still a target there, every place refused `folded`.
  const baseFolded = new Set(base.layout.folds.flatMap((f) => f.panes));
  const inBase = (pane: K): boolean => base.layout.panes.has(pane) || baseFolded.has(pane);
  /**
   * The pane the base draws for `pane` of the basis: itself, or (the subject's own stack, on the lift) its stack's drawn
   * member; on the lift, a pane the base folds is itself too (its places are refused `folded`, so a host can show it).
   */
  const atOf = (pane: K): K | null => {
    if (inBase(pane)) return pane;
    const mates = (stackOf(laid.state, pane)?.members ?? []).filter((m) => !inSubject(m));
    return mates.map((m) => drawnAs(base.state, m)).find(inBase) ?? null;
  };

  const gone = goneSides(ctx, own);
  const targets: PlaceTarget<K>[] = [];
  const zones: PlaceZone<SplitPlace<K>>[] = [];
  const drawn = [...laid.layout.panes].flatMap(([pane, rect]) => {
    if (basis === "lift" && home && pane === own) return [];
    const at = atOf(pane);
    return at === null || ctx.still?.(at) ? [] : [{ pane, rect, at, parts: ops.parts?.(laid.state, pane, rect) ?? [] }];
  });
  // Panes share edges only, so they share their layers: two for each part (its slots, then itself), the home band's, and
  // the body's.
  const bodyLayer = 2 * Math.max(0, ...drawn.map(({ parts }) => parts.length)) + 2;
  for (const { pane, rect, at, parts } of drawn) {
    let layer = 0;
    const group = `pane:${key(pane)}`;
    const zone = (place: SplitPlace<K> | null, shape: PlaceZone<SplitPlace<K>>["shape"], target: string, slot?: Rect): void =>
      void zones.push({ place, shape, layer, target, group, ...(slot ? { slot } : {}) });

    const members = stackOf(laid.state, pane)?.members ?? [pane];
    const seen = new Set<string>();
    for (const part of parts) {
      let id = `part:${key(pane)}:${part.key}`;
      for (let n = 2; seen.has(id); n++) id = `part:${key(pane)}:${part.key}#${n}`;
      seen.add(id);
      targets.push({ id, priority: 1, hit: { ...part.rect }, pane, at, part: part.key });
      layer++;
      (part.slots ?? []).forEach((slot, i) => {
        const shown = within(slot, rect);
        // Slot `i` stands before the `i`-th member: its index counts the members that stay.
        const index = i < members.length ? members.slice(0, i).filter((m) => !inSubject(m)).length : undefined;
        if (shown) zone(index === undefined ? { kind: "join", at } : { kind: "join", at, index }, rectShape(shown), id, slot);
      });
      layer++;
      const shown = within(part.rect, rect);
      if (shown) zone({ kind: "join", at }, rectShape(shown), id);
    }

    // A run neighbor: its gone sides give their strips to the center, and the swap spans the neighbor share across the
    // run; the center's end on the facing side is the home band, a zone of home over the swap.
    const neighbor = gone.get(lift.layout.panes.has(pane) ? pane : at);
    const paneOptions: PaneRegionOptions = neighbor
      ? { ...regionOptions, sides: PANE_SIDES.filter((s) => !neighbor.sides.includes(s)), ...(neighbor.axis === "y" ? { centerX: neighborSwap } : { centerY: neighborSwap }) }
      : regionOptions;
    const shapes = paneRegionShapes(rect, paneOptions);
    const [from, , to] = shapes.center as [{ x: number; y: number }, unknown, { x: number; y: number }];
    const c = paneCenter(rect, paneOptions);
    const depthOf: Readonly<Record<Side, number>> = { top: c.top, right: c.width - c.right, bottom: c.height - c.bottom, left: c.left };
    const band = neighbor?.facing ? homeBandOf(rect, c, { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y }, neighbor.facing) : null;
    layer = bodyLayer - 1;
    if (band) zone(null, rectShape(band), group);
    layer = bodyLayer;
    zone({ kind: "swap", at }, shapes.center, group);
    // A side with no depth (a pane no wider than the center's least) is a line on the pane's edge: listed last, so the
    // regions that hold the edge are read there.
    const sides = paneOptions.sides ?? PANE_SIDES;
    for (const side of [...sides.filter((s) => depthOf[s] > 0), ...sides.filter((s) => !(depthOf[s] > 0))]) zone({ kind: "beside", at, side }, shapes[side], group);
    targets.push({ id: group, priority: 2, hit: { ...rect }, pane, at });
  }
  return { targets, zones };
}
