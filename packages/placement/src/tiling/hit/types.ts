/** The shapes of a tiling drag's hit half. Types only, and its defaults; see ./index. */
import type { Point, Rect } from "../../geometry";
import type { Side } from "../../side";
import { PLACEMENT_HIT_DEFAULTS, type PlacementBasis, type PlacementHitOptions, type PlacementHold } from "../../solver";
import type { Target } from "../../target";
import { NEIGHBOR_SWAP, type SplitZoneOptions } from "../split-solver";
import type { TilingAfter, TilingHeld, TilingLaidOut } from "../tree";

/** Which layout a drag hit-tests, fixed at the lift: the lift (a host that draws marks) or the base (a host that draws the landed layout). */
export type TilingBasis = PlacementBasis;

/** A hit target, in `@n-uf/motion/drag`'s target shape. */
export interface TilingHitTarget<K> extends Target {
  /** The pane the basis draws under it (for home, the subject's own). */
  readonly pane: K;
  /** The pane its places name (`at`), as the base draws it. */
  readonly at: K;
  /** The part's key, on a part's target. */
  readonly part?: string;
  /** Home's target: the subject's lift rect. */
  readonly home?: true;
}

/**
 * The hit's options: how the places lie on a pane (`SplitZoneOptions`), the hold's measures (`PlacementHitOptions`: the
 * edge measure, the travel measure inside one pane, and the cap on both), and where the hold starts.
 */
export interface TilingHitOptions<K> extends SplitZoneOptions<K>, PlacementHitOptions {
  /**
   * Where the drag's one hold starts. A hit made at a pickup starts at home: make it with `start: "home"`. A hit made
   * in mid-drag starts from nothing held. Left out, the hold starts from nothing held; with `"home"` its first step is
   * the hold rule from home taken at that point (`hold({ place: "home", from: point }, point)`), and with no home
   * (`TilingHit.home` is null) it starts from nothing held as well. The start applies once, to the first step; a later
   * read never applies it again. The pure `hold(state, point)` does not read it.
   */
  readonly start?: "home";
}

/**
 * The hit's defaults: 6 px past the edge, 24 px of travel inside one pane, each at most a quarter of the zone (`cap`);
 * a run neighbor's swap spans 56 % across the run, each side strip 22 %, so a strip is about as large as a normal side
 * band (a side insert is as easy to hit there as on any other pane).
 */
export const TILING_HIT_DEFAULTS: { readonly edge: number; readonly travel: number; readonly cap: number; readonly neighborSwap: number } = {
  ...PLACEMENT_HIT_DEFAULTS,
  neighborSwap: NEIGHBOR_SWAP,
};

/** What the hold rule keeps: the held place's id, and the point the place was taken from. */
export type TilingHold = PlacementHold;

/** The part of a drag intent's frame the reader reads. */
export interface TilingHitFrame<T> {
  readonly shown: T | null;
}

/**
 * A lift-basis mark: a region of the lift layout, of the held place's kind. Beside: the target pane's half on that
 * side, as drawn. A swap: the target's outline, and the wash in the open slot (home; none when the release leaves no
 * slot). A join: the target's outline, and its slot when the join has an index.
 */
export type TilingMark<K> =
  | { readonly kind: "beside"; readonly at: K; readonly side: Side; readonly rect: Rect }
  | { readonly kind: "swap"; readonly at: K; readonly rect: Rect; readonly wash: Rect | null }
  | { readonly kind: "join"; readonly at: K; readonly rect: Rect; readonly slot: Rect | null };

/**
 * A point over a rail of a folding layout (`SplitLayout.folds`): the rail (the index in the basis's `folds` of the fold
 * heading it) and the pane whose spine segment is painted there (`paintedSpines`), null in a gap or past the last
 * segment. A rail takes no drop: the whole of its box is refused.
 */
export interface TilingFolded<K> {
  readonly rail: number;
  readonly pane: K | null;
}

/** What a frame reads off the hit. */
export interface TilingHitRead<K> {
  /** The held place, home included; null when nothing is held outside home. */
  readonly held: TilingHeld<K> | null;
  /** The refused place under the pointer, when nothing is held (nothing is drawn for it). */
  readonly refused: TilingHeld<K> | null;
  /** The lift basis's mark for the held place; null on the base basis, at home, and with nothing held. */
  readonly mark: TilingMark<K> | null;
  /**
   * Under a fold, the rail under the pointer in the frame drawn for the hold the read started from, and the pane
   * painted there; null off every rail of that frame. There the frame stays: nothing is held on the lift basis, and on
   * the base basis the hold is the one the read started from.
   */
  readonly folded: TilingFolded<K> | null;
}

/**
 * The options a `@n-uf/motion/drag` intent takes to read the hit: no home (home is a place of the hit, held by the one
 * rule; the intent's own home test would cut it at the plain edge), no time-based gate or hold, and a band as wide as
 * the edge measure so the intent keeps every target the hit still holds. The hit decides; the intent shows it. A host
 * adds no time gate of its own (a dwell): the hold is the hit's, by distance.
 */
export interface TilingHitIntent<K> {
  readonly tuning: {
    readonly aimSpeed: number;
    readonly dwell: number;
    readonly switchHold: number;
    readonly roomAfter: number;
    readonly band: number;
    readonly bandShare: number;
    readonly breakthrough: number;
    readonly gapGrace: number;
  };
  readonly placeOf: (target: TilingHitTarget<K>, point: Point, previous: string | null) => string | null;
}

/**
 * A drag's hit: built once per drag and basis (`drag.hit(basis)` gives the same one again), its targets and zones fixed
 * for the drag. It hit-tests `drag[hit.basis]`, the lift or the base.
 */
export interface TilingHit<T, K> {
  readonly basis: TilingBasis;
  /** Home: the subject's lift rect, or null when the release leaves no slot. */
  readonly home: Rect | null;
  /** Every target, fixed for the drag. */
  readonly targets: readonly TilingHitTarget<K>[];
  /**
   * The options for a drag intent (`createDragIntent({ ...hit.intent })`). Its `tuning.band` is the edge measure the
   * hit resolved, px.
   */
  readonly intent: TilingHitIntent<K>;
  /**
   * The cap the hit resolved: the most either measure is of the held zone's extent, per axis (`TilingHitOptions.cap`,
   * default 0.25, never below 0). Read-only; the edge measure beside it is `intent.tuning.band`.
   */
  readonly cap: number;
  /** The zone map: the place id at `point` with nothing held (`"home"` for home), or null. Pure. */
  placeAt(point: Point): string | null;
  /**
   * The hold rule: what is held at `point` after `state` (null: nothing held yet). Pure: a host with no intent steps it
   * itself. On the base basis it never changes to a place of a pane drawn as a strip at the lift and in the frame drawn
   * for `state`, unless `state` is already a place of that pane; there it stays `state`.
   */
  hold(state: TilingHold | null, point: Point): TilingHold | null;
  /** The place an id names (hosts never parse ids). */
  heldOf(id: string): TilingHeld<K> | null;
  /**
   * The intent's `placeOf`: the held place at `point` when it is on `target`, else null. Steps the drag's one hold, once
   * per point. `previous` is not read: the hold is the hit's. Home and a part are both priority 1, so where a part lies
   * over home the intent may pick the part; its `placeOf` then answers null, and home wins.
   */
  placeOf(target: TilingHitTarget<K>, point: Point, previous?: string | null): string | null;
  /** The intent's frame at `point`, read: the held place, the refused one, the lift basis's mark, and the rail under the pointer. */
  read(frame: TilingHitFrame<TilingHitTarget<K>>, point: Point): TilingHitRead<K>;
  /**
   * Under a fold, with nothing held: the rail of the frame drawn then (the basis's layout) whose box holds `point`, and
   * the pane painted there at the drag's `railOffset`, read anew at every call; null off every rail. Pure. During a drag
   * the strip under the pointer is `read(...).folded`, read from the frame drawn for the hold.
   */
  foldedAt(point: Point): TilingFolded<K> | null;
  /** What a frame draws: the lift on the lift basis; on the base basis `after(held)`, the lift at home, the base with nothing held. */
  drawn(read: TilingHitRead<K>): TilingLaidOut<T, K>;
  /** What a release commits: `after(held)`, else home's. */
  release(read: TilingHitRead<K>): TilingAfter<T, K>;
}
