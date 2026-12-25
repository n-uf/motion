/**
 * The hit half of a drag over any solver: which place the pointer is over. Built once, at the lift, from the zones the
 * solver lists on one fixed layout; nothing is laid out for a frame but the previews a hold asks for.
 *
 * - **The zone rule**: at a point the lowest layer's zone wins, and within a layer the first in the solver's list, so an
 *   edge two zones share always reads the same. A place exists when its preview is not refused; a refused zone falls to
 *   the zone beneath it in its own group, never sideways to another group's. A place whose preview has the lift's
 *   arrangement is home.
 * - **One hold rule, two measures**: the held place keeps its zone until the pointer is `edge` px past the edge of the
 *   part of that zone which shows (what no zone above it covers), home included. Inside the held place's own group, not
 *   over home, it also keeps until the pointer is `travel` px from where the place was taken. Two zones in no group never
 *   share one, so nothing but the edge measure keeps them. Each measure is at most `cap` of the held zone's extent on each
 *   axis. Any change of place takes the point anew.
 * - **What is painted and takes no drop moves nothing** (`PlacementLayout.inertAt`): over such a point of the frame drawn
 *   for the hold, the lift basis holds nothing and the base basis keeps the hold.
 * - **A pane seen closed takes no drop** (`PlacementLayout.closed`): on the base basis the hold does not change to a place
 *   on a pane that is closed at the lift and in the frame drawn for the hold, unless it already is a place of that pane.
 * - **Content that runs past the area** is hit only where the area shows it: outside the area no place is taken, and one
 *   held is let go past the edge measure.
 */
import { contains, distance, overlaps, type Point, type Rect } from "../geometry";
import { boxOf, inShape, minusShape, nearShape, rectShape } from "./polygon";
import type {
  PlacementBasis,
  PlacementDrag,
  PlacementHeld,
  PlacementHit,
  PlacementHitOptions,
  PlacementHold,
  PlacementLaid,
  PlacementLayout,
  PlacementRefusal,
  PlacementSolver,
  PlaceTarget,
  PlaceZone,
} from "./types";

/** The hold's default measures: 6 px past the edge, 24 px of travel inside one group, each at most a quarter of the zone. */
export const PLACEMENT_HIT_DEFAULTS: { readonly edge: number; readonly travel: number; readonly cap: number } = { edge: 6, travel: 24, cap: 0.25 };

interface Zone<K, P> {
  readonly given: PlaceZone<P>;
  readonly place: Place<K, P>;
  readonly box: Rect;
  /** Its group, or undefined for none (an empty one is none). */
  readonly group: string | undefined;
}

interface Place<K, P> {
  readonly key: string;
  readonly held: PlacementHeld<P>;
  /** The pane of the base it names. */
  readonly at: K | null;
  readonly group: string | undefined;
  readonly zones: Zone<K, P>[];
  readonly targets: Set<string>;
}

/** What the hit reads of a solver: `PlacementDrag.hit` passes the drag's own, a host with other zones over the same drag its own. */
export type PlacementMap<S, K, P, L extends PlacementLayout<K> = PlacementLayout<K>> = Pick<PlacementSolver<S, K, P, L>, "arrangement" | "candidates" | "placeKey" | "stackOf">;

/**
 * The hit of `drag` on `basis`, over the zones and place keys of `map`. `drag.hit` is this over the drag's own solver,
 * remembered; call it yourself for a second map over the same drag (other region sizes).
 */
export function placementHit<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(
  drag: PlacementDrag<S, K, P, L, R>,
  map: PlacementMap<S, K, P, L>,
  basis: PlacementBasis,
  options: PlacementHitOptions = {},
): PlacementHit<S, K, P, L, R> {
  const { lift, base, home, area } = drag;
  const edge = Math.max(0, options.edge ?? PLACEMENT_HIT_DEFAULTS.edge);
  const travel = Math.max(0, options.travel ?? PLACEMENT_HIT_DEFAULTS.travel);
  const cap = Math.max(0, options.cap ?? PLACEMENT_HIT_DEFAULTS.cap);
  const candidates = map.candidates(drag, basis);
  const targets: readonly PlaceTarget<K>[] = Object.freeze([...(home ? [{ id: "home", priority: 1, hit: { ...home }, pane: null, at: null } as const] : []), ...candidates.targets]);
  const targetAt = new Map(targets.map((t) => [t.id, t.at]));

  // Every place by key, and every zone, lowest layer first (a stable sort keeps the solver's order within one).
  const homePlace: Place<K, P> = { key: "home", held: { kind: "home" }, at: null, group: undefined, zones: [], targets: new Set(["home"]) };
  const byKey = new Map([[homePlace.key, homePlace]]);
  const listed: readonly PlaceZone<P>[] = [...(home ? [{ place: null, shape: rectShape(home), layer: 0, target: "home" }] : []), ...[...candidates.zones].sort((a, b) => a.layer - b.layer)];
  const zones = listed.map((given): Zone<K, P> => {
    const group = given.group || undefined;
    let place = homePlace;
    if (given.place !== null) {
      const key = map.placeKey(given.place);
      place = byKey.get(key) ?? { key, held: { kind: "place", place: given.place }, at: targetAt.get(given.target) ?? null, group, zones: [], targets: new Set() };
      byKey.set(key, place);
      place.targets.add(given.target);
    }
    const zone: Zone<K, P> = { given, place, box: boxOf(given.shape), group };
    place.zones.push(zone);
    return zone;
  });

  const previewOf = (place: Place<K, P>) => drag.after(place.held.kind === "home" ? null : place.held.place);
  const live = (place: Place<K, P>): boolean => place === homePlace || previewOf(place).refusal === null;
  const liftArrangement = map.arrangement(lift.state);
  const subjectKey = drag.subject.kind === "pane" ? drag.subject.pane : drag.subject.stack.active;
  // A subject closed at the lift (carried in) opens on any drop, so no place is home for it, however alike.
  const carriedIn = !!lift.layout.closed?.(map.stackOf?.(lift.state, subjectKey)?.active ?? subjectKey);
  const homeMemo = new Map<Place<K, P>, boolean>([[homePlace, true]]);
  /** A live place whose release has the lift's arrangement: it is home (never for a subject closed at the lift). */
  const homeLike = (place: Place<K, P>): boolean => {
    let is = homeMemo.get(place);
    if (is === undefined) homeMemo.set(place, (is = !carriedIn && live(place) && (previewOf(place).state === lift.state || map.arrangement(previewOf(place).state) === liftArrangement)));
    return is;
  };

  /** The topmost live place at a content point (no hold, home-likeness not applied), and the refused place it fell through. */
  const rawAt = (p: Point): { readonly place: Place<K, P> | null; readonly refused: Place<K, P> | null } => {
    let refused: Place<K, P> | null = null;
    let group: string | undefined;
    let layer = -Infinity;
    for (const zone of zones) {
      // The first zone met in a layer is the one read there; a group once met is the only one looked under.
      if (zone.given.layer === layer || (group !== undefined && zone.group !== undefined && zone.group !== group) || !inShape(zone.given.shape, p)) continue;
      if (live(zone.place)) return { place: zone.place, refused: null };
      refused ??= zone.place;
      layer = zone.given.layer;
      group ??= zone.group;
    }
    return { place: null, refused };
  };
  const effective = (place: Place<K, P> | null): Place<K, P> | null => (place && homeLike(place) ? homePlace : place);

  // The host's scroll, asked at every read. Content that runs past the area is hit only where the area shows it.
  const contentAt = (point: Point): Point => {
    const by = drag.scroll?.();
    return by ? { x: point.x + by.x, y: point.y + by.y } : point;
  };
  const cropped = drag.scroll !== undefined || lift.layout.content !== undefined || base.layout.content !== undefined;
  const shows = (point: Point): boolean => !cropped || contains(area, point, 0);

  let homeZones: readonly Zone<K, P>[] | null = null;
  /** Every zone of `place`; home's are its own and those of every place that gives the lift back. */
  const zonesOf = (place: Place<K, P>): readonly Zone<K, P>[] => (place === homePlace ? (homeZones ??= zones.filter((zone) => homeLike(zone.place))) : place.zones);
  const visibleMemo = new Map<Zone<K, P>, readonly (readonly Point[])[]>();
  /** The part of a zone that shows: less every lower layer's zone that would be read there (a live one, or another group's). */
  const visibleOf = (zone: Zone<K, P>): readonly (readonly Point[])[] => {
    let visible = visibleMemo.get(zone);
    if (!visible) {
      const above = zones.filter(
        (z) =>
          z.given.layer < zone.given.layer &&
          z.place !== zone.place &&
          overlaps(z.box, zone.box) &&
          (live(z.place) || (z.group !== undefined && zone.group !== undefined && z.group !== zone.group)),
      );
      visible = above.reduce<Point[][]>((shapes, z) => shapes.flatMap((shape) => minusShape(shape, z.given.shape)), [[...zone.given.shape]]);
      visibleMemo.set(zone, visible);
    }
    return visible;
  };
  const capped = (px: number, extent: number): number => Math.min(px, cap * extent);
  /** The edge measure: `p` lies within `edge` px (capped by the zone's extent, per axis) of where one of the place's zones shows. */
  const near = (place: Place<K, P>, p: Point): boolean =>
    zonesOf(place).some((zone) => {
      const ex = capped(edge, zone.box.width);
      const ey = capped(edge, zone.box.height);
      return nearShape(zone.given.shape, p, ex, ey) && visibleOf(zone).some((shape) => nearShape(shape, p, ex, ey));
    });
  /** The travel measure: inside the held place's group (not over home), within `travel` px (capped) of where it was taken. */
  const keepsByTravel = (place: Place<K, P>, from: Point, p: Point): boolean => {
    if (place.group === undefined || (home && contains(home, p, 0)) || !zones.some((z) => z.group === place.group && inShape(z.given.shape, p))) return false;
    const box = boxOf(place.zones.flatMap((z) => rectShape(z.box)));
    const rx = capped(travel, box.width);
    const ry = capped(travel, box.height);
    return rx > 0 && ry > 0 && ((p.x - from.x) / rx) ** 2 + ((p.y - from.y) / ry) ** 2 < 1;
  };

  const frameOf = (hold: PlacementHold | null): PlacementLaid<S, K, L> => {
    if (basis === "lift") return lift;
    const place = hold === null ? undefined : byKey.get(hold.place);
    return place === undefined ? base : place === homePlace ? lift : previewOf(place);
  };
  const inertIn = (frame: PlacementLaid<S, K, L>, p: Point): K | null | undefined => frame.layout.inertAt?.(p);
  /** Whether the hold may not change to `place`: its pane is closed at the lift and in the frame drawn, and is not the held one. */
  const seenClosed = (hold: PlacementHold | null, place: Place<K, P>): boolean => {
    if (basis !== "base" || place.at === null || !lift.layout.closed?.(place.at)) return false;
    if (hold !== null && byKey.get(hold.place)?.at === place.at) return false;
    return !!frameOf(hold).layout.closed?.(place.at);
  };

  const hold = (state: PlacementHold | null, point: Point): PlacementHold | null => {
    const p = contentAt(point);
    if (inertIn(frameOf(state), p) !== undefined) return basis === "lift" ? null : state;
    if (cropped && distance(area, point) > edge) return null;
    const now = shows(point) ? effective(rawAt(p).place) : null;
    if (state) {
      if (now && now.key === state.place) return state;
      const held = byKey.get(state.place);
      if (held && (near(held, p) || keepsByTravel(held, state.from, p))) return state;
    }
    if (now && seenClosed(state, now)) return state;
    return now ? { place: now.key, from: { x: p.x, y: p.y } } : null;
  };
  const heldOf = (key: string): PlacementHeld<P> | null => byKey.get(key)?.held ?? null;
  const refusedAt = (point: Point): P | null => {
    const refused = shows(point) ? rawAt(contentAt(point)).refused : null;
    return refused && refused.held.kind === "place" ? refused.held.place : null;
  };

  return {
    basis,
    targets,
    zones: listed,
    edge,
    cap,
    placeAt(point) {
      const p = contentAt(point);
      if (!shows(point) || inertIn(frameOf(null), p) !== undefined) return null;
      return effective(rawAt(p).place)?.key ?? null;
    },
    refusedAt,
    hold,
    heldOf,
    onTarget: (state, id) => state !== null && !!byKey.get(state.place)?.targets.has(id),
    read(state, point) {
      const held = state === null ? null : heldOf(state.place);
      const inert = inertIn(frameOf(state), contentAt(point));
      return { held, refused: held || inert !== undefined ? null : refusedAt(point), inert };
    },
    drawn: frameOf,
    release(state) {
      const held = state === null ? null : heldOf(state.place);
      return drag.after(held?.kind === "place" ? held.place : null);
    },
  };
}
