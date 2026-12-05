import type { Point, Rect } from "../shapes";

/**
 * The edge scroll step: while a dragged item is held near either end of a box whose content runs past it, the content
 * moves toward that end, faster the deeper the pointer is in the end zone. Pure: the host passes the box, the point,
 * the offset it has now, how far the content can move, and the time since its last step, and writes the offset back.
 *
 * - **The end zones**: at each end of the box along `axis`, `min(zone, length × zoneShare)` px long.
 * - **Depth** (`edgeScrollDepth`): 0 outside both zones or off the box across; in a zone, from 0 at its inner edge to 1
 *   at the box's end, linear, signed: negative toward the start (the offset falls), positive toward the end.
 * - **A step** (`edgeScrollStep`): `offset + depth × speed × dt / 1000`, clamped to `[0, maxOffset]`. Linear, no
 *   easing; a box whose content fits (`maxOffset` 0 or less) never moves.
 *
 * See docs/motion-reference.md, where the step is documented.
 */

/** The axis the box's content moves along: `"x"`, left to right; `"y"`, top to bottom. */
export type EdgeScrollAxis = "x" | "y";

/** Tunables of the edge scroll step. */
export interface EdgeScrollTuning {
  /** The longest an end zone is, px. Default 24. */
  readonly zone: number;
  /** The most an end zone is of the box's length. Default 0.25. */
  readonly zoneShare: number;
  /** The speed at full depth, px per second. Default 800. */
  readonly speed: number;
}

/** Defaults of {@link EdgeScrollTuning}. */
export const EDGE_SCROLL_DEFAULTS: EdgeScrollTuning = { zone: 24, zoneShare: 0.25, speed: 800 };

const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

/**
 * How deep `point` is in an end zone of `box` along `axis`, signed: from 0 at the zone's inner edge to -1 at the box's
 * start or 1 at its end; 0 off both zones, and off the box across `axis` or along it.
 */
export function edgeScrollDepth(box: Rect, axis: EdgeScrollAxis, point: Point, tuning: Partial<EdgeScrollTuning> = {}): number {
  const t: EdgeScrollTuning = { ...EDGE_SCROLL_DEFAULTS, ...tuning };
  const [start, length, at, crossStart, crossLength, cross] =
    axis === "y" ? [box.y, box.height, point.y, box.x, box.width, point.x] : [box.x, box.width, point.x, box.y, box.height, point.y];
  if (!(length > 0) || cross < crossStart || cross > crossStart + crossLength || at < start || at > start + length) return 0;
  const zone = Math.max(0, Math.min(finite(t.zone, EDGE_SCROLL_DEFAULTS.zone), length * finite(t.zoneShare, EDGE_SCROLL_DEFAULTS.zoneShare)));
  if (zone <= 0) return 0;
  const fromStart = at - start;
  const fromEnd = start + length - at;
  if (fromStart < zone) return -(zone - fromStart) / zone;
  if (fromEnd < zone) return (zone - fromEnd) / zone;
  return 0;
}

/**
 * The offset after one step of `dt` ms with `point` held over `box`: `offset` moved by `depth × speed × dt / 1000`
 * (see {@link edgeScrollDepth}), clamped to `[0, maxOffset]`. Outside the end zones, or with a `dt` that is not a
 * positive number, the offset only comes back clamped.
 */
export function edgeScrollStep(
  box: Rect,
  axis: EdgeScrollAxis,
  point: Point,
  offset: number,
  maxOffset: number,
  dt: number,
  tuning: Partial<EdgeScrollTuning> = {},
): number {
  const max = Math.max(0, finite(maxOffset, 0));
  const from = Math.min(max, Math.max(0, finite(offset, 0)));
  if (!(dt > 0) || !Number.isFinite(dt)) return from;
  const depth = edgeScrollDepth(box, axis, point, tuning);
  const speed = finite(tuning.speed ?? EDGE_SCROLL_DEFAULTS.speed, EDGE_SCROLL_DEFAULTS.speed);
  return Math.min(max, Math.max(0, from + (depth * speed * dt) / 1000));
}
