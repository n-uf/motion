/**
 * Lane geometry: where a pointer lies in, along and across a lane, which lanes and rects touch, and how far a distance
 * may reach into one. Every measure of the pointer reads the lane's hit area (`hits`, else `rect`); `rect` alone is where
 * the lane is drawn (docs/motion.md, "The landing model").
 */
import type { Point, Rect } from "../../shapes";
import { clampInto, distanceTo, inRect } from "../kinematics";
import type { LandingLane, LandingRegions, LandingSpot } from "./types";

/**
 * `px`, as a distance reaching into something `t` thick: at most `share` of `t`. The one place the lane-share rule lives.
 * A thickness that isn't positive (zero, negative, not a number) caps nothing. The cap is the thickness divided by the
 * share's reciprocal, so the default third is exact (a 24 px lane gives 8, not a hair under it).
 */
function capBy(t: number, px: number, share: number): number {
  if (!(t > 0) || share === Infinity) return px;
  return Math.min(px, t / (1 / share));
}
/**
 * `px`, as a distance reaching from `from` into `rect` at `p`: at most `share` of the rect's extent in each direction the
 * pointer lies past `from`'s rect (out of its side, the rect's extent across; past its end, along). So a bar beside a
 * lane is measured across it, and a long rect past a lane's end along its length.
 */
export function reachInto(rect: Rect, from: Rect, p: Point, px: number, share: number): number {
  let m = px;
  if (p.x < from.x || p.x > from.x + from.width) m = capBy(rect.width, m, share);
  if (p.y < from.y || p.y > from.y + from.height) m = capBy(rect.height, m, share);
  return m;
}
/**
 * `px`, as a distance reaching into `lane` at `p`: at most `share` of its thickness there, the stretch of its hit area
 * across its axis through `p` (`stretchAt`).
 */
export const intoLane = (lane: LandingLane, p: Point, px: number, share: number): number => {
  const [lo, hi] = stretchAt(lane, p);
  return capBy(hi - lo, px, share);
};

export const laneIn = (regions: LandingRegions, id: string | null): LandingLane | undefined => (id ? regions.lanes.find((l) => l.id === id) : undefined);
export const spotIn = (lane: LandingLane | undefined, id: string | null): LandingSpot | undefined => (lane && id ? lane.spots.find((s) => s.id === id) : undefined);

/** A lane's hit rects: its `hits`, or its `rect` when it gives none. */
const hitsOf = (lane: LandingLane): readonly Rect[] => (lane.hits && lane.hits.length > 0 ? lane.hits : [lane.rect]);
/** `p` is inside the lane: inside one of its hit rects. */
export const inLane = (lane: LandingLane, p: Point): boolean => hitsOf(lane).some((r) => inRect(r, p));
/** `p` is within `grow` of the lane's hit area. */
export const nearHits = (lane: LandingLane, p: Point, grow: number): boolean => hitsOf(lane).some((r) => inRect(r, p, grow));
/** How far `p` lies from the lane's hit area (0 inside it). */
export const distanceToLane = (lane: LandingLane, p: Point): number => Math.min(...hitsOf(lane).map((r) => distanceTo(r, p)));
/** The hit rect `p` is in, else the one nearest it. */
export const hitAt = (lane: LandingLane, p: Point): Rect => hitsOf(lane).reduce((m, r) => (distanceTo(r, p) < distanceTo(m, p) ? r : m));
/** Two lanes touch where their hit areas touch. */
export const lanesTouch = (a: LandingLane, b: LandingLane): boolean => hitsOf(a).some((r) => hitsOf(b).some((s) => touches(r, s)));
/** A rect touches the lane's hit area. */
export const touchesLane = (r: Rect, lane: LandingLane): boolean => hitsOf(lane).some((s) => touches(r, s));
/**
 * The stretch of the lane's hit area across its axis, along the line through `p`: the hit rects that line crosses, joined
 * where they meet (where two of a lane's own hit rects meet there is no side), the piece `p` lies in. Outside the hit
 * area, the nearest hit rect's extent across. For a lane hit in one rect, that rect's extent across its axis.
 */
function stretchAt(lane: LandingLane, p: Point): readonly [number, number] {
  const ax = lane.axis === "x";
  const at = ax ? p.x : p.y;
  const across = ax ? p.y : p.x;
  const span = (r: Rect): [number, number] => (ax ? [r.y, r.y + r.height] : [r.x, r.x + r.width]);
  if (!inLane(lane, p)) return span(hitAt(lane, p));
  const spans = hitsOf(lane)
    .filter((r) => (ax ? r.x <= at && at <= r.x + r.width : r.y <= at && at <= r.y + r.height))
    .map(span)
    .sort((a, b) => a[0] - b[0]);
  let lo = -Infinity;
  let hi = -Infinity;
  for (const [a, b] of spans) {
    if (a > hi + 1e-6) {
      if (lo <= across && across <= hi) break;
      lo = a;
    }
    hi = Math.max(hi, b);
  }
  return [lo, hi];
}
/**
 * How deep `p` lies inside `lane` (0 on its edge or outside): measured across the lane along the line through `p`, from
 * the two ends of the stretch of hit area `p` is in (`stretchAt`: for a lane hit in one rect, its two sides parallel to
 * its axis, a rail's long sides, a bar's), and only from those that face into `stage`: an end on the stage's edge is
 * open, as deep as the pointer can go. The lane's ends along its own axis never count, wherever they lie (a rail's end
 * that meets a bar is no wall), so for a lane hit in one rect the depth is the same all along the lane.
 */
export function depthIn(lane: LandingLane, p: Point, stage: Rect): number {
  if (!inLane(lane, p)) return 0;
  const [lo, hi] = stretchAt(lane, p);
  const on = (a: number, b: number): boolean => Math.abs(a - b) < 1;
  const sides =
    lane.axis === "x"
      ? [on(lo, stage.y) ? Infinity : p.y - lo, on(hi, stage.y + stage.height) ? Infinity : hi - p.y]
      : [on(lo, stage.x) ? Infinity : p.x - lo, on(hi, stage.x + stage.width) ? Infinity : hi - p.x];
  return Math.max(0, Math.min(...sides));
}
export const lerp = (a: Point, b: Point, u: number): Point => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
/** Where the step from `a` (outside `r`) to `b` (inside it) crosses into `r`, as a share of the step (0 to 1). */
function entryOf(r: Rect, a: Point, b: Point): number {
  const enter = (from: number, to: number, lo: number, hi: number): number => (from < lo ? (lo - from) / (to - from) : from > hi ? (hi - from) / (to - from) : 0);
  return Math.min(1, Math.max(0, enter(a.x, b.x, r.x, r.x + r.width), enter(a.y, b.y, r.y, r.y + r.height)));
}
/** Whether the step from `a` to `b` meets `r` at all. */
function meets(r: Rect, a: Point, b: Point): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [from, to, lo, hi] of [
    [a.x, b.x, r.x, r.x + r.width],
    [a.y, b.y, r.y, r.y + r.height],
  ] as const) {
    const d = to - from;
    if (d === 0) {
      if (from < lo || from > hi) return false;
      continue;
    }
    const u = (lo - from) / d;
    const v = (hi - from) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}
/**
 * Where the step from `a` (outside the lane's hit area) to `b` (inside it) first crosses into the hit area, as a share of
 * the step: the earliest crossing into any of its hit rects the step meets.
 */
export const entryInto = (lane: LandingLane, a: Point, b: Point): number => Math.min(...hitsOf(lane).filter((r) => meets(r, a, b)).map((r) => entryOf(r, a, b)), 1);
export const alongOf = (lane: LandingLane, p: Point): number => (lane.axis === "x" ? p.x : p.y);
export const acrossOf = (lane: LandingLane, p: Point): number => (lane.axis === "x" ? p.y : p.x);
/** `p` lies along one of the lane's refused stretches. */
export const overRefusedStretch = (lane: LandingLane, p: Point): boolean => {
  const a = alongOf(lane, p);
  return lane.refused.some((r) => a >= r.along[0] && a <= r.along[1]);
};
/** Two rects meet: they overlap or touch (within 1 px), corners included. */
const touches = (a: Rect, b: Rect): boolean => a.x <= b.x + b.width + 1 && b.x <= a.x + a.width + 1 && a.y <= b.y + b.height + 1 && b.y <= a.y + a.height + 1;
/** `p` onto `stage` when it lies past it by at most `reach`; else null (nowhere). */
export function ontoStage(stage: Rect, p: Point, reach: number): Point | null {
  if (!inRect(stage, p, reach)) return null;
  return clampInto(stage, p);
}
/** `p` lies on one of `stage`'s edges, or past it. */
export const onStageEdge = (stage: Rect, p: Point): boolean => p.x <= stage.x || p.y <= stage.y || p.x >= stage.x + stage.width || p.y >= stage.y + stage.height;

/** The spot a point along `lane` picks: the spot whose stretch holds it, null over a refused stretch, else the nearest. */
export function pick(lane: LandingLane, a: number): LandingSpot | null {
  if (lane.refused.some((r) => a >= r.along[0] && a <= r.along[1])) return null;
  const hit = lane.spots.find((s) => a >= s.along[0] && a <= s.along[1]);
  if (hit) return hit;
  let best: LandingSpot | null = null;
  let dist = Infinity;
  for (const s of lane.spots) {
    const d = a < s.along[0] ? s.along[0] - a : a - s.along[1];
    if (d < dist) {
      best = s;
      dist = d;
    }
  }
  return best;
}
