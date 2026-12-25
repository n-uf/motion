/**
 * The solver interface and what a drag over it gives. Types only; see ./index and docs/placement.md, Entry: solver.
 *
 * Coordinates: a solver lays its panes out in **content** coordinates. Where the content is no larger than the area they
 * are the stage's. A host that scrolls the content says how far (`PlacementDragOptions.scroll`), and every point it asks
 * about is a stage point.
 */
import type { Point, Rect } from "../geometry";
import type { Target } from "../target";

/** A stack of keys drawn as its active member. */
export interface PlacementStack<K> {
  readonly id: string;
  readonly members: readonly K[];
  readonly active: K;
}

/**
 * What a drag moves: one pane (a member of a stack is torn out of it), or a whole stack, every member as one. A stack
 * subject carries the stack as the solver reported it at the lift (`stackOf`), so a change that places it after its
 * release has its members.
 */
export type PlacementSubject<K> = { readonly kind: "pane"; readonly pane: K } | { readonly kind: "stack"; readonly stack: PlacementStack<K> };

/** The least a layout says: every open pane's rect. A solver's own layout adds its fields. */
export interface PlacementLayout<K> {
  readonly panes: ReadonlyMap<K, Rect>;
  /** The box the panes run in, where it is larger than the area (a strip that scrolls). Default: the area. */
  readonly content?: Rect;
  /** The order the layout was made with, for a model that closes some panes and keeps the first of them open. */
  readonly order?: readonly K[];
  /**
   * What the layout paints at `point` that takes no drop and moves nothing (a closed pane's spine): its key, null in a
   * gap of it, undefined off it. A model that paints none leaves it out.
   */
  inertAt?(point: Point): K | null | undefined;
  /** Where the layout draws `key` closed, else null. A pane seen closed takes no drop on the base basis. A model that closes none leaves it out. */
  closed?(key: K): Rect | null;
}

/**
 * Why a place takes no release, as a code. `"withheld"` is the core's own: the solver gave no preview of the place (the
 * host's rule against it). Every other code is the solver's.
 */
export interface PlacementRefusal {
  readonly code: "withheld" | (string & {});
}

/** The refusal of a place the solver withholds. */
export interface PlacementWithheld {
  readonly code: "withheld";
}

/** A state and its layout. */
export interface PlacementLaid<S, K, L extends PlacementLayout<K> = PlacementLayout<K>> {
  readonly state: S;
  readonly layout: L;
}

/** What a release on one place commits, and what a frame holding it draws. */
export interface PlacementPreview<S, K, L extends PlacementLayout<K> = PlacementLayout<K>, R extends PlacementRefusal = PlacementRefusal> extends PlacementLaid<S, K, L> {
  /** Null, or why the place takes nothing. A refused preview carries the lift's state and layout. */
  readonly refusal: R | PlacementWithheld | null;
  /** The subject's rect in `layout`; null when refused. */
  readonly landing: Rect | null;
}

/** A hit target in the root `Target` shape (`@n-uf/motion/drag`'s), with the pane it lies on. */
export interface PlaceTarget<K> extends Target {
  /** The pane of the basis it lies on; null for home and for a target between panes. */
  readonly pane: K | null;
  /** The pane of the base a place on it names; null where it names none. */
  readonly at: K | null;
  /** The key of the part of the pane it is (a title bar, a tab strip), on a part's target. */
  readonly part?: string;
}

/** One convex zone of one place. Several zones may name the same place. */
export interface PlaceZone<P> {
  /** The place; null for a zone of home. */
  readonly place: P | null;
  /** Its corners in order (either way round), in content coordinates: a convex polygon. */
  readonly shape: readonly Point[];
  /**
   * A lower layer shows over a higher one. The lift rect is home at layer 0, added by the drag, so a solver's layers
   * start at 1. Zones of one layer share edges only: on a shared edge the first in the list wins, and only it is read.
   */
  readonly layer: number;
  /** The id of the `PlaceTarget` it lies on. */
  readonly target: string;
  /**
   * What the zone belongs to (one pane): the travel measure keeps a place only while the pointer is in a zone of the held
   * place's own group, and a refused zone falls to a zone of its group beneath it, never to another group's. Left out,
   * or empty, the zone is in no group: no travel measure keeps it, whatever its neighbors leave out.
   */
  readonly group?: string;
  /** The rect the place fills or marks, where it is not the target's own (a tab's slot). */
  readonly slot?: Rect;
}

/** Every place of a drag on one basis: the targets, and the zones on them. */
export interface PlaceCandidates<K, P> {
  readonly targets: readonly PlaceTarget<K>[];
  readonly zones: readonly PlaceZone<P>[];
}

/** The layout a drag hit-tests, fixed at the lift: the lift, or the base (the subject released). */
export type PlacementBasis = "lift" | "base";

/** A drag's fixed parts, as a solver reads them. */
export interface PlacementContext<S, K, L extends PlacementLayout<K> = PlacementLayout<K>> {
  readonly subject: PlacementSubject<K>;
  readonly area: Rect;
  /** The state at the lift, laid out: what is drawn before the drag, and what a release on home commits. */
  readonly lift: PlacementLaid<S, K, L>;
  /** The state with the subject released, laid out: what a frame draws at rest. */
  readonly base: PlacementLaid<S, K, L>;
  /** The gap the release leaves: the subject's lift rect, or null when the release takes no open pane away. */
  readonly home: Rect | null;
}

/**
 * One layout model as the drag, the hit and the conformance run read it. Every method is pure. `solve`, `candidates` and
 * `preview` carry the model; the rest name and compare its states and places.
 */
export interface PlacementSolver<
  TState,
  TKey,
  TPlace,
  TLayout extends PlacementLayout<TKey> = PlacementLayout<TKey>,
  TRefusal extends PlacementRefusal = PlacementRefusal,
> {
  /** `state` laid out in `area`. `first`: the panes to keep open first, for a model that may close some; others ignore it. */
  solve(state: TState, area: Rect, first?: readonly TKey[]): TLayout;
  /**
   * Every place of the subject on `basis`, as convex zones over the layout of that basis. It never asks whether a place
   * fits: one that would not is still listed, so room never moves the map.
   */
  candidates(drag: PlacementContext<TState, TKey, TLayout>, basis: PlacementBasis): PlaceCandidates<TKey, TPlace>;
  /**
   * The one layout of `place`, judged: what a release there commits. A refused one carries the lift's state and layout.
   * Null withholds the place: it is refused `"withheld"`, its zone stays on the map. Withholding reads the states and the
   * place only, never the area or a layout.
   */
  preview(drag: PlacementContext<TState, TKey, TLayout>, place: TPlace): PlacementPreview<TState, TKey, TLayout, TRefusal> | null;
  /** `state` without the subject. */
  release(state: TState, subject: PlacementSubject<TKey>): TState;
  /** Every subject `state` offers: each pane, each stack whole and each of its members. Every key of `state` is among them. */
  subjects(state: TState): readonly PlacementSubject<TKey>[];
  /** A place as a string, never `"home"` or empty: equal strings are the same place. */
  placeKey(place: TPlace): string;
  /** Which panes stand where, sizes left out: equal strings are the same arrangement. A place that gives the lift's is home. */
  arrangement(state: TState): string;
  /** The stack `key` is a member of, or null; leave it out where the model has no stacks. */
  stackOf?(state: TState, key: TKey): PlacementStack<TKey> | null;
  /** True where `preview` may withhold a place (give null): the conformance run then requires one to be seen. */
  readonly withholds?: boolean;
}

/** What `placementDrag` reads: the model, the stage, and the host's scroll. */
export interface PlacementDragOptions<S, K, P, L extends PlacementLayout<K> = PlacementLayout<K>, R extends PlacementRefusal = PlacementRefusal> {
  readonly solver: PlacementSolver<S, K, P, L, R>;
  /** The stage the state is laid out in, px. */
  readonly area: Rect;
  /**
   * How far the host has scrolled the content, px: a stage point `p` lies over the content at `p + scroll()`. Asked at
   * every read and never kept, so content scrolled under a still pointer is read anew. Default: 0, 0.
   */
  readonly scroll?: () => Point;
}

/** What the hold rule keeps: the held place's key (`"home"` for home), and the content point it was taken at. */
export interface PlacementHold {
  readonly place: string;
  readonly from: Point;
}

/** A held place: home, or one of the solver's. */
export type PlacementHeld<P> = { readonly kind: "home" } | { readonly kind: "place"; readonly place: P };

/** What a hold reads at a point. */
export interface PlacementRead<K, P> {
  /** The held place, home included; null when nothing is held. */
  readonly held: PlacementHeld<P> | null;
  /** The refused place under the pointer, when nothing is held. */
  readonly refused: P | null;
  /** What the frame drawn for the hold paints there that moves nothing (`PlacementLayout.inertAt`). */
  readonly inert: K | null | undefined;
}

/** The hold's measures. */
export interface PlacementHitOptions {
  /** How far past the held zone's visible edge the place is kept, px. Default 6. */
  readonly edge?: number;
  /** How far from where it was taken a place is kept inside its own group, px. Default 24. */
  readonly travel?: number;
  /** The most either measure is of the held zone's extent, per axis. Default 0.25. */
  readonly cap?: number;
}

/** A drag's hit on one basis: its targets and zones are fixed for the drag. Every method is pure. */
export interface PlacementHit<S, K, P, L extends PlacementLayout<K> = PlacementLayout<K>, R extends PlacementRefusal = PlacementRefusal> {
  readonly basis: PlacementBasis;
  /** Home's target first, when there is a home, then the solver's. */
  readonly targets: readonly PlaceTarget<K>[];
  /** Every zone, lowest layer first, home's lift rect included. */
  readonly zones: readonly PlaceZone<P>[];
  /** The edge measure as resolved, px. */
  readonly edge: number;
  /** The cap as resolved. */
  readonly cap: number;
  /** The zone map: the place's key at `point` with nothing held (`"home"` for home), or null. */
  placeAt(point: Point): string | null;
  /** The refused place the map falls through at `point` to nothing, or null. */
  refusedAt(point: Point): P | null;
  /** The hold rule: what is held at `point` after `hold` (null: nothing yet). A drag taken up at a press starts from `{ place: "home", from: point }`. */
  hold(hold: PlacementHold | null, point: Point): PlacementHold | null;
  /** The place a key names, home included; null for a key of no place. */
  heldOf(key: string): PlacementHeld<P> | null;
  /** Whether a zone of the held place lies on the target `id`: what a drag intent's `placeOf` asks. */
  onTarget(hold: PlacementHold | null, id: string): boolean;
  /** What `hold` reads at `point`. */
  read(hold: PlacementHold | null, point: Point): PlacementRead<K, P>;
  /** What a frame draws for `hold`: the lift on the lift basis; on the base basis the place's preview, the lift at home, the base with nothing held. */
  drawn(hold: PlacementHold | null): PlacementLaid<S, K, L>;
  /** What a release commits: the held place's preview, else home's. */
  release(hold: PlacementHold | null): PlacementPreview<S, K, L, R>;
}

/** A drag of one subject: its lift, its base, its home, and the one layout of each held place. */
export interface PlacementDrag<S, K, P, L extends PlacementLayout<K> = PlacementLayout<K>, R extends PlacementRefusal = PlacementRefusal> extends PlacementContext<S, K, L> {
  /** The host's scroll, as given (`PlacementDragOptions.scroll`). */
  readonly scroll?: () => Point;
  /** THE layout of `place`; null is home. The same place gives the same object. */
  after(place: P | null): PlacementPreview<S, K, L, R>;
  /** The drag's hit on `basis`. Remembered per basis: every call gives the same one, and the first call's options stand. */
  hit(basis: PlacementBasis, options?: PlacementHitOptions): PlacementHit<S, K, P, L, R>;
}
