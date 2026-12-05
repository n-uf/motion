/**
 * Where a folding layout's spine segments are painted: `paintedSpines(layout, railOffset)`. A rail whose content runs
 * past its box (a segment floor, `SplitFold.segmentFloor`) shows a part of it, moved by the host's offset; the layout's
 * `spines` are content positions, this is what is painted. The drag's hit reads it too, so a point over a rail answers
 * the pane painted there. Pure. See docs/placement.md, Entry: tiling, "A folding split tree".
 */
import { contains, type Point, type Rect } from "../geometry";
import type { SplitFoldGeometry } from "./fold";

/** What a painted rail reads of a layout: its segments and its folds (a `SplitLayout`, or a drag's `TilingLaidOut`). */
export interface FoldedLayout<K> {
  readonly spines: ReadonlyMap<K, Rect>;
  readonly folds: readonly SplitFoldGeometry<K>[];
}

/**
 * How far a rail's content is moved along its edge, px, from the rail box's top or left (on a right-to-left page too:
 * the host converts). Asked with the fold heading the rail (`folds[railOf]`) and its index in `folds`, the host's key
 * for the rail. Not clamped: a segment moved past the box is cut, or not painted. A value that is not a finite number
 * reads 0.
 */
export type RailOffset<K> = (rail: SplitFoldGeometry<K>, index: number) => number;

/** The offset of the rail headed by `folds[index]`, as read: a finite number, else 0. */
function offsetOf<K>(folds: readonly SplitFoldGeometry<K>[], index: number, railOffset: RailOffset<K> | undefined): number {
  const v = railOffset?.(folds[index]!, index);
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/** `r` moved by `-offset` along a rail of `axis` (a sideways fold's rail runs top to bottom), cut to `box`; null when nothing is left. */
function paint(r: Rect, axis: SplitFoldGeometry<unknown>["axis"], offset: number, box: Rect): Rect | null {
  if (axis === "x") {
    const y0 = Math.max(r.y - offset, box.y);
    const y1 = Math.min(r.y - offset + r.height, box.y + box.height);
    return y1 > y0 ? { x: r.x, y: y0, width: r.width, height: y1 - y0 } : null;
  }
  const x0 = Math.max(r.x - offset, box.x);
  const x1 = Math.min(r.x - offset + r.width, box.x + box.width);
  return x1 > x0 ? { x: x0, y: r.y, width: x1 - x0, height: r.height } : null;
}

/**
 * Each spine segment of `layout` as it is painted: moved by its rail's offset along the rail (`railOffset`, default 0
 * everywhere) and cut to the rail's box; a segment wholly off the box is absent. Where a rail's content fits its box
 * and the offset is 0, this is `layout.spines`. Pure: every call reads the offsets anew.
 */
export function paintedSpines<K>(layout: FoldedLayout<K>, railOffset?: RailOffset<K>): Map<K, Rect> {
  const out = new Map<K, Rect>();
  const offsets = new Map<number, number>();
  for (const fold of layout.folds) {
    const head = layout.folds[fold.railOf]!;
    let offset = offsets.get(fold.railOf);
    if (offset === undefined) offsets.set(fold.railOf, (offset = offsetOf(layout.folds, fold.railOf, railOffset)));
    for (const pane of fold.panes) {
      const r = layout.spines.get(pane);
      if (!r) continue;
      const painted = paint(r, head.axis, offset, head.rail);
      if (painted) out.set(pane, painted);
    }
  }
  return out;
}

/**
 * The rail whose box holds `point` (the index of the fold heading it) and the pane painted there, null in a gap or
 * past the last segment; null when no rail's box holds it. @internal Read by the drag's hit.
 */
export function railAt<K>(layout: FoldedLayout<K>, point: Point, railOffset?: RailOffset<K>): { readonly rail: number; readonly pane: K | null } | null {
  const rail = layout.folds.findIndex((f, i) => f.railOf === i && contains(f.rail, point, 0));
  if (rail < 0) return null;
  for (const [pane, r] of paintedSpines(layout, railOffset)) {
    if (layout.folds.some((f) => f.railOf === rail && f.panes.includes(pane)) && contains(r, point, 0)) return { rail, pane };
  }
  return { rail, pane: null };
}
