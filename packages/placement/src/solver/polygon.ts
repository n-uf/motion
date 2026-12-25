/**
 * Convex polygons as zones: whether a point is in one or near it, and one less another. Pure. `rectShape` is public (a
 * solver whose zones are rects writes them with it); the rest is the hit's.
 */
import type { Point, Rect } from "../geometry";

type Shape = readonly Point[];

/** A point this close to an edge, px, is on it. */
const ON_EDGE = 1e-9;
/** A piece under this area, px², is none. */
const NO_AREA = 1e-6;

/** The corners of `r`, from its top left. */
export const rectShape = (r: Rect): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height },
  { x: r.x, y: r.y + r.height },
];

/** The least rect that holds `points`. */
export function boxOf(points: Shape): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Each edge of `shape`, as its two ends. */
const edgesOf = (shape: Shape): [Point, Point][] => shape.map((a, i) => [a, shape[(i + 1) % shape.length]!]);

/** How far `p` lies from the line through `a` and `b`, px: above 0 on one side of it, under it on the other, 0 where they are one point. */
function sideOf(a: Point, b: Point, p: Point): number {
  // The line's direction first: along an axis it is exactly 1, so an upright cut lands on its own coordinate.
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return length > 0 ? ((b.x - a.x) / length) * (p.y - a.y) - ((b.y - a.y) / length) * (p.x - a.x) : 0;
}

/** Twice the area of `shape`, above 0 or under it by the way round its corners go. */
const turn = (shape: Shape): number => edgesOf(shape).reduce((sum, [a, b]) => sum + a.x * b.y - b.x * a.y, 0);

/** Whether `p` lies in the convex `shape`, edges included. An upright edge is read to the bit, a slanted one to `ON_EDGE`. */
export function inShape(shape: Shape, p: Point): boolean {
  // The outermost corners first: exact on a rect, and the only bound along a shape of no area. Plain loops, as a pointer
  // move asks this of every zone.
  let [fromLeft, fromRight, fromTop, fromBottom] = [false, false, false, false];
  for (const c of shape) {
    if (c.x <= p.x) fromLeft = true;
    if (c.x >= p.x) fromRight = true;
    if (c.y <= p.y) fromTop = true;
    if (c.y >= p.y) fromBottom = true;
  }
  if (!fromLeft || !fromRight || !fromTop || !fromBottom) return false;
  let [over, under] = [false, false];
  for (let i = 0; i < shape.length; i++) {
    const side = sideOf(shape[i]!, shape[(i + 1) % shape.length]!, p);
    if (side > ON_EDGE) over = true;
    else if (side < -ON_EDGE) under = true;
  }
  return !over || !under;
}

/** How far `p` lies from the segment `a` to `b`. */
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Whether `p` lies in the convex `shape`, or past its edge by no more than `ex` px across and `ey` px down (an ellipse at a corner). */
export function nearShape(shape: Shape, p: Point, ex: number, ey: number): boolean {
  if (inShape(shape, p)) return true;
  const sx = ex > 0 ? 1 / ex : 1e9;
  const sy = ey > 0 ? 1 / ey : 1e9;
  const scaled = (q: Point): Point => ({ x: q.x * sx, y: q.y * sy });
  return edgesOf(shape).some(([a, b]) => toSegment(scaled(p), scaled(a), scaled(b)) <= 1);
}

/** The part of the convex `shape` on the side of the line `a` to `b` where `sideOf` times `sign` is not above 0. */
function cut(shape: Shape, a: Point, b: Point, sign: number): Point[] {
  const out: Point[] = [];
  for (const [p, q] of edgesOf(shape)) {
    const fp = sign * sideOf(a, b, p);
    const fq = sign * sideOf(a, b, q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

/** The convex `shape` less the convex `hole`, as convex pieces: past each edge of the hole in turn, within the ones before it. */
export function minusShape(shape: Shape, hole: Shape): Point[][] {
  const way = Math.sign(turn(hole));
  if (way === 0) return [[...shape]];
  const pieces: Point[][] = [];
  let rest: Point[] = [...shape];
  for (const [a, b] of edgesOf(hole)) {
    pieces.push(cut(rest, a, b, way));
    rest = cut(rest, a, b, -way);
  }
  return pieces.filter((piece) => piece.length >= 3 && Math.abs(turn(piece)) / 2 > NO_AREA);
}
