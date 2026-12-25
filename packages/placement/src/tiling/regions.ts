/**
 * A pane's drop regions: a center rectangle (a drop there swaps with the pane) and four side trapezoids (a drop there
 * splits the pane on that side), formed by the diagonals from each pane corner to the nearest corner of the center.
 * The five regions cover the pane with no gaps and no overlaps.
 *
 * Meant for `@n-uf/motion/drag`'s `placeOf(target, point, previous)`: one target per pane (`paneTargets`), its place
 * the region under the pointer, the previous region held for `hysteresis` px past its boundary so a pointer resting on
 * a boundary doesn't flicker. A region that takes no drop is the consumer's to answer with a null place.
 */
import { clamp, type Point, type Rect, type Size } from "../geometry";
import type { Side } from "../side";

export type PaneRegion = "center" | Side;

/** The sides in their tie-break order: at an exact diagonal the first wins (a corner resolves to `top`). */
export const PANE_SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

export interface PaneRegionOptions {
  /** The center rectangle's share of each pane axis (0.05 to 0.95); `centerX` / `centerY` override one axis. */
  readonly center?: number;
  readonly centerX?: number;
  readonly centerY?: number;
  /** The least the center spans on either axis, px (a small pane keeps a usable center). */
  readonly centerMin?: number;
  /** How far past its boundary the previous region holds, px. */
  readonly hysteresis?: number;
  /** Device pixels per px: the center's edges snap to that grid, as the browser draws them. */
  readonly pixelRatio?: number;
  /**
   * The pane's center rectangle as the host already has it (pane-local px, as `paneCenter` gives), used as it is in
   * place of measuring: `center`, `centerX`, `centerY`, `centerMin` and `pixelRatio` are not read. Only `paneRegion`
   * reads it; its `width` and `height` are the pane's own size for the hold toward the middle.
   */
  readonly paneCenter?: PaneCenter;
  /**
   * The sides that exist (default: all four). A point is in the center unless it lies past the center's edge toward a
   * side that exists: a side left out gives its whole strip to the center, which then reaches the pane's edge there.
   */
  readonly sides?: readonly Side[];
}

export const PANE_REGION_DEFAULTS: Required<Omit<PaneRegionOptions, "centerX" | "centerY" | "paneCenter" | "sides">> = { center: 0.34, centerMin: 24, hysteresis: 6, pixelRatio: 1 };

/** The center rectangle of a pane of `size`, in pane-local px (origin at the pane's top-left corner). */
export interface PaneCenter {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const snap = (v: number, ratio: number): number => Math.round(v * ratio) / ratio;

/** Where the center rectangle of a pane of `size` lies, by these options. */
export function paneCenter(size: Size, options: PaneRegionOptions = {}): PaneCenter {
  const o = { ...PANE_REGION_DEFAULTS, ...options };
  const width = Math.max(0, size.width);
  const height = Math.max(0, size.height);
  const ratio = o.pixelRatio > 0 ? o.pixelRatio : 1;
  const rx = clamp(o.centerX ?? o.center, 0.05, 0.95);
  const ry = clamp(o.centerY ?? o.center, 0.05, 0.95);
  const cw = Math.min(width, Math.max(width * rx, Math.min(o.centerMin, width)));
  const ch = Math.min(height, Math.max(height * ry, Math.min(o.centerMin, height)));
  return { width, height, left: snap((width - cw) / 2, ratio), top: snap((height - ch) / 2, ratio), right: snap((width + cw) / 2, ratio), bottom: snap((height + ch) / 2, ratio) };
}

/** How deep past the center a point is toward each side, as a share of that side's band (positive: in that band). */
function depths(p: Point, c: PaneCenter): { side: Side; depth: number }[] {
  return [
    { side: "top", depth: (c.top - p.y) / Math.max(c.top, 1) },
    { side: "right", depth: (p.x - c.right) / Math.max(c.width - c.right, 1) },
    { side: "bottom", depth: (p.y - c.bottom) / Math.max(c.height - c.bottom, 1) },
    { side: "left", depth: (c.left - p.x) / Math.max(c.left, 1) },
  ];
}

/** The region a pane-local point is in, by position alone: the side it is deepest past the center toward, of the sides that exist. */
function rawRegion(p: Point, c: PaneCenter, sides?: readonly Side[]): PaneRegion {
  let best: PaneRegion = "center";
  let deepest = 0;
  for (const d of depths(p, c)) {
    if (sides && !sides.includes(d.side)) continue;
    if (d.depth > deepest) {
      deepest = d.depth;
      best = d.side;
    }
  }
  return best;
}

/** `p` moved `by` px into `region` (toward the pane's middle for the center). */
function toward(p: Point, region: PaneRegion, by: number, c: PaneCenter): Point {
  if (region === "left") return { x: p.x - by, y: p.y };
  if (region === "right") return { x: p.x + by, y: p.y };
  if (region === "top") return { x: p.x, y: p.y - by };
  if (region === "bottom") return { x: p.x, y: p.y + by };
  const dx = c.width / 2 - p.x;
  const dy = c.height / 2 - p.y;
  const len = Math.hypot(dx, dy);
  if (len <= by || len === 0) return { x: c.width / 2, y: c.height / 2 };
  return { x: p.x + (dx / len) * by, y: p.y + (dy / len) * by };
}

/**
 * The regions of `pane` as convex polygons, in the same coordinates as `pane`: the center rectangle, and each side's
 * trapezoid from the pane's two corners on that side to the center's two nearest corners. They are the regions
 * `paneRegion` names (no hysteresis): a point inside one, off its shared edges, is in that region, and together they
 * cover the pane and nothing past it, whichever sides exist. A side left out of `options.sides` has no polygon (empty):
 * the center reaches the pane's edge there, and a neighboring side's polygon is cut square at that corner instead of
 * along the diagonal, so nothing is ever joined into a shape with an inward corner.
 *
 * Two bands part along the line where the point is as deep in one as in the other, a depth counted in shares of the band
 * or in px where the band is under 1 px. From a band under 1 px that line meets the pane's edge short of the corner, and
 * the other side's polygon takes the corner with one point more. A side whose band has no depth (a pane no wider than
 * the center's least) is a line on the pane's edge.
 */
export function paneRegionShapes(pane: Rect, options: PaneRegionOptions = {}): Readonly<Record<PaneRegion, readonly Point[]>> {
  const c = options.paneCenter ?? paneCenter(pane, options);
  const at = (x: number, y: number): Point => ({ x: pane.x + x, y: pane.y + y });
  const has = (s: Side): boolean => !options.sides || options.sides.includes(s);
  // The pane's edge and the center's edge on each side; the pixel grid may round the center past the pane, never the shape.
  const edge: Readonly<Record<Side, number>> = { top: 0, right: c.width, bottom: c.height, left: 0 };
  const inner: Readonly<Record<Side, number>> = { top: c.top, right: Math.min(c.right, c.width), bottom: Math.min(c.bottom, c.height), left: c.left };

  /** The edge a side's polygon shares with what lies around the corner toward `next`, from the pane's edge in to the center. */
  const cut = (side: Side, next: Side): Point[] => {
    const across = next === "left" || next === "right";
    const point = (along: number, deep: number): Point => (across ? at(along, deep) : at(deep, along));
    // `next` left out: square, at the pane's own edge.
    if (!has(next)) return [point(edge[next], edge[side]), point(edge[next], inner[side])];
    const band = Math.abs(edge[side] - inner[side]);
    const nextBand = Math.abs(edge[next] - inner[next]);
    const met = Math.min(band, nextBand, 1);
    const corner = point(edge[next], edge[side]);
    const center = point(inner[next], inner[side]);
    if (met === 1) return [corner, center];
    // Where the parting line meets the pane: `met` of each band's unit (its own length, or 1 px) out from the center.
    const out = (s: Side, length: number): number => inner[s] + Math.sign(edge[s] - inner[s]) * met * Math.max(length, 1);
    const meets = point(nextBand <= band ? edge[next] : out(next, nextBand), nextBand <= band ? out(side, band) : edge[side]);
    return nextBand < band ? [corner, meets, center] : [meets, center];
  };
  const polygon = (side: Side, from: Side, to: Side): Point[] => {
    if (!has(side)) return [];
    const [start, ...back] = cut(side, from);
    return [start!, ...cut(side, to), ...back.reverse()];
  };

  const l = has("left") ? inner.left : 0;
  const r = has("right") ? inner.right : c.width;
  const t = has("top") ? inner.top : 0;
  const b = has("bottom") ? inner.bottom : c.height;
  return {
    center: [at(l, t), at(r, t), at(r, b), at(l, b)],
    top: polygon("top", "left", "right"),
    right: polygon("right", "top", "bottom"),
    bottom: polygon("bottom", "right", "left"),
    left: polygon("left", "bottom", "top"),
  };
}

/**
 * The drop region of `pane` (in the same coordinates as `point`) the point is in. With a `previous` region, the point
 * has to be `hysteresis` px past that region's boundary before the region changes: no time-based debounce, only
 * geometry. A host that has measured the center itself passes it as `options.paneCenter`; the same center gives the
 * same region as the one measured here.
 */
export function paneRegion(pane: Rect, point: Point, previous: PaneRegion | null = null, options: PaneRegionOptions = {}): PaneRegion {
  const c = options.paneCenter ?? paneCenter(pane, options);
  const p = { x: point.x - pane.x, y: point.y - pane.y };
  const raw = rawRegion(p, c, options.sides);
  const by = Math.max(0, options.hysteresis ?? PANE_REGION_DEFAULTS.hysteresis);
  if (previous === null || by === 0 || previous === raw) return raw;
  return rawRegion(toward(p, previous, by, c), c, options.sides) === previous ? previous : raw;
}
