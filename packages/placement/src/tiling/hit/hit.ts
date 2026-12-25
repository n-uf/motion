/** A tiling drag's hit in the tiling's own words, over the core's hit of the split tree's zones. Internal: see ./index. */
import type { Point, Rect } from "../../geometry";
import type { Side } from "../../side";
import { placementHit, type PlacementDrag, type PlacementHold, type PlacementMap } from "../../solver";
import { railAt, type RailOffset } from "../painted";
import type { SplitPlace, SplitPlacementLayout } from "../split-solver";
import type { TilingAfter, TilingHeld, TilingLaidOut, TilingRefusal } from "../tree";
import type { TilingBasis, TilingHit, TilingHitFrame, TilingHitOptions, TilingHitRead, TilingHitTarget, TilingMark } from "./types";

/** What `tilingDrag` hands its hit. @internal */
export interface TilingHitContext<T, K> {
  /** The core's drag over the split tree. */
  readonly drag: PlacementDrag<T, K, SplitPlace<K>, SplitPlacementLayout<K>, TilingRefusal<K>>;
  /** The solver whose zones and place ids this hit has: the drag's, with the hit's own options. */
  readonly map: PlacementMap<T, K, SplitPlace<K>, SplitPlacementLayout<K>>;
  readonly lift: TilingLaidOut<T, K>;
  readonly base: TilingLaidOut<T, K>;
  readonly after: (held: TilingHeld<K>) => TilingAfter<T, K>;
  /** The pane the lift draws the subject as. */
  readonly own: K;
  /** The host's offset of each rail of the frame drawn (`TilingDragOptions.railOffset`). */
  readonly railOffset?: RailOffset<K>;
}

const HOME: TilingHeld<never> = { kind: "home" };

const half = (r: Rect, side: Side): Rect =>
  side === "left"
    ? { x: r.x, y: r.y, width: r.width / 2, height: r.height }
    : side === "right"
      ? { x: r.x + r.width / 2, y: r.y, width: r.width / 2, height: r.height }
      : side === "top"
        ? { x: r.x, y: r.y, width: r.width, height: r.height / 2 }
        : { x: r.x, y: r.y + r.height / 2, width: r.width, height: r.height / 2 };

/**
 * The hit of a tiling drag on `basis`: the core's zone map and hold (`placementHit`), with what is the tiling's own: the
 * drag's one stateful hold a drag intent steps, the rails a frame paints, and the lift basis's marks. @internal Built by
 * `TilingDrag.hit`.
 */
export function createTilingHit<T, K>(ctx: TilingHitContext<T, K>, basis: TilingBasis, options: TilingHitOptions<K> = {}): TilingHit<T, K> {
  const { drag, lift, base, after, own } = ctx;
  const { home } = drag;
  const core = placementHit(drag, ctx.map, basis, options);
  const targets: readonly TilingHitTarget<K>[] = Object.freeze(core.targets.map((t): TilingHitTarget<K> => (t.id === "home" ? { ...t, pane: own, at: own, home: true } : (t as TilingHitTarget<K>))));
  const heldOf = (id: string): TilingHeld<K> | null => {
    const held = core.heldOf(id);
    return held?.kind === "place" ? held.place : held && HOME;
  };
  const foldedIn = (state: PlacementHold | null, p: Point) => railAt(core.drawn(state).layout, p, ctx.railOffset);

  // The drag's one hold, stepped once per point.
  let state: PlacementHold | null = null;
  // `start: "home"` holds home before the first step, once; with no home the hold starts from nothing held.
  let startAtHome = options.start === "home" && home !== null;
  // The hold the step at the last point started from: its frame is the one the pointer was over.
  let stepFrom: PlacementHold | null = null;
  let last: Point | null = null;
  const current = (p: Point): PlacementHold | null => {
    if (!last || last.x !== p.x || last.y !== p.y) {
      if (startAtHome) {
        startAtHome = false;
        state = { place: "home", from: { x: p.x, y: p.y } };
      }
      stepFrom = state;
      state = core.hold(state, p);
      last = { x: p.x, y: p.y };
    }
    return state;
  };
  const placeOf = (target: TilingHitTarget<K>, p: Point): string | null => {
    const s = current(p);
    return s && core.onTarget(s, target.id) ? s.place : null;
  };

  /** The mark of a held place: a region of its pane as the lift draws it, and a join's slot. */
  const markOf = (id: string, held: SplitPlace<K>): TilingMark<K> | null => {
    const zone = core.zones.find((z) => z.place !== null && ctx.map.placeKey(z.place) === id);
    const pane = targets.find((t) => t.id === zone?.group)?.hit;
    if (!zone || !pane) return null;
    if (held.kind === "beside") return { kind: "beside", at: held.at, side: held.side, rect: half(pane, held.side) };
    if (held.kind === "swap") return { kind: "swap", at: held.at, rect: { ...pane }, wash: home ? { ...home } : null };
    return { kind: "join", at: held.at, rect: { ...pane }, slot: zone.slot ? { ...zone.slot } : null };
  };
  const read = (frame: TilingHitFrame<TilingHitTarget<K>>, p: Point): TilingHitRead<K> => {
    const s = current(p);
    const place = s ? heldOf(s.place) : null;
    // The strip painted under the pointer in the frame it was over; there the hold stayed, whatever target the intent
    // shows (the frame does not move).
    const folded = foldedIn(stepFrom, p);
    const kept = folded !== null && basis === "base";
    const held = place === null || place.kind === "home" || kept || (frame.shown && core.onTarget(s, frame.shown.id)) ? place : null;
    return { held, refused: held || folded ? null : core.refusedAt(p), mark: basis === "lift" && s && held && held.kind !== "home" ? markOf(s.place, held) : null, folded };
  };

  return {
    basis,
    home: home ? { ...home } : null,
    cap: core.cap,
    targets,
    intent: {
      tuning: { aimSpeed: Infinity, dwell: 0, switchHold: 0, roomAfter: 0, band: core.edge, bandShare: 1, breakthrough: 0, gapGrace: 0 },
      placeOf: (t, p) => placeOf(t, p),
    },
    placeAt: (p) => core.placeAt(p),
    hold: (from, p) => core.hold(from, p),
    heldOf,
    placeOf: (t, p) => placeOf(t, p),
    read,
    foldedAt: (p) => foldedIn(null, p),
    drawn: (r) => (basis === "lift" ? lift : r.held === null ? base : r.held.kind === "home" ? lift : after(r.held)),
    release: (r) => after(r.held ?? HOME),
  };
}
