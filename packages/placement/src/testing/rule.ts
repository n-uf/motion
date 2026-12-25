/**
 * The zone rule by brute force over the solver's own list of zones, apart from the library's lookup: every zone that holds
 * the point, ranked, and the first live one. Also a polygon's corners read for turns. See ./placement.
 */
import type { Point, Rect } from "../../index";
import type { PlacementBasis, PlacementDrag, PlacementLayout, PlacementRefusal, PlacementSolver, PlaceZone } from "../solver";

/** Closer than this to an edge, px, a point is on it: not decided here. */
const EDGE = 1e-6;

/** How far `p` lies inside each edge of `shape`, by the way its corners go; the turn at each corner. */
const insets = (shape: readonly Point[], p: Point): number[] =>
  shape.flatMap((a, i) => {
    const b = shape[(i + 1) % shape.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return length > EDGE ? [((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length] : [];
  });

/** Whether a point is strictly in a convex shape, on its edge, or outside it. */
function where(shape: readonly Point[], p: Point): "in" | "edge" | "out" {
  const d = insets(shape, p);
  const way = d.reduce((sum, v) => sum + v, 0) < 0 ? -1 : 1;
  return d.length >= 3 && d.every((v) => way * v > EDGE) ? "in" : d.every((v) => way * v >= -EDGE) ? "edge" : "out";
}

/** The area of a polygon, px². */
export const areaOf = (shape: readonly Point[]): number => Math.abs(shape.reduce((sum, a, i) => sum + a.x * shape[(i + 1) % shape.length]!.y - shape[(i + 1) % shape.length]!.x * a.y, 0)) / 2;

/** Whether every corner of `shape` turns the same way (one that goes straight on turns neither). */
export function convex(shape: readonly Point[]): boolean {
  const turns = shape.map((b, i) => {
    const a = shape[(i + shape.length - 1) % shape.length]!;
    const c = shape[(i + 1) % shape.length]!;
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  });
  return shape.length >= 3 && (turns.every((t) => t >= -EDGE) || turns.every((t) => t <= EDGE));
}

/** The box a zone spans. */
export function spanOf(shape: readonly Point[]): Rect {
  const [xs, ys] = [shape.map((p) => p.x), shape.map((p) => p.y)];
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** What the rule says at a content point. */
export interface Ruled<P> {
  /** The key of the place there, `"home"` for home; null for none. */
  readonly key: string | null;
  /** The refused place on top, where there is none. */
  readonly refused: P | null;
  /** The zone read, before a place that gives the lift back is told as home. */
  readonly zone: PlaceZone<P> | null;
  /** On an edge, or over what the basis paints that takes no drop: not decided here. */
  readonly tie: boolean;
  /** Two zones of one group and layer hold the point. */
  readonly doubled: boolean;
}

/** The rule for one drag on one basis: a reader of content points, over the zones the solver lists when asked anew. */
export function zoneRule<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(solver: PlacementSolver<S, K, P, L, R>, drag: PlacementDrag<S, K, P, L, R>, basis: PlacementBasis) {
  const { zones, targets } = solver.candidates(drag, basis);
  const { home, lift } = drag;
  const corners = home && [
    { x: home.x, y: home.y },
    { x: home.x, y: home.y + home.height },
    { x: home.x + home.width, y: home.y + home.height },
    { x: home.x + home.width, y: home.y },
  ];
  const all: readonly PlaceZone<P>[] = [...(corners ? [{ place: null, shape: corners, layer: 0, target: "home" }] : []), ...zones];
  const live = (zone: PlaceZone<P>): boolean => zone.place === null || drag.after(zone.place).refusal === null;
  const lifted = solver.arrangement(lift.state);
  const { subject } = drag;
  const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const closed = lift.layout.closed?.(solver.stackOf?.(lift.state, key)?.active ?? key);
  /** Whether a live place gives the lift back: it is home. A subject closed at the lift opens on any drop. */
  const givesLift = (place: P): boolean => !closed && solver.arrangement(drag.after(place).state) === lifted;
  const at = (p: Point): Ruled<P> => {
    const held = all.map((zone) => ({ zone, spot: where(zone.shape, p) })).filter(({ spot }) => spot !== "out");
    const none = { key: null, refused: null, zone: null, doubled: false };
    if (held.some(({ spot }) => spot === "edge") || drag[basis].layout.inertAt?.(p) !== undefined) return { ...none, tie: true };
    const ranked = held.map(({ zone }) => zone).sort((a, b) => a.layer - b.layer);
    const group = ranked.find((zone) => zone.group)?.group;
    const read = ranked.filter((zone) => !zone.group || zone.group === group);
    const doubled = read.some((zone, i) => i > 0 && zone.layer === read[i - 1]!.layer);
    const zone = read.find(live) ?? null;
    if (!zone) return { key: null, refused: read[0]?.place ?? null, zone: null, tie: false, doubled };
    return { key: zone.place === null || givesLift(zone.place) ? "home" : solver.placeKey(zone.place), refused: null, zone, tie: false, doubled };
  };
  return { at, all, targets, live, givesLift, inside: (zone: PlaceZone<P>, p: Point): boolean => where(zone.shape, p) === "in" };
}

export type ZoneRule<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal> = ReturnType<typeof zoneRule<S, K, P, L, R>>;
