/** A lane's place guides in one layout: a box over free room, a line at a joint, a striped end where a neighbor gives way. */
import { EPS, clamp, rect, type Axis, type Rect } from "@n-uf/placement";
import { len, lo } from "../aim";
import type { DockLayout } from "../model";
import { along, mid, overlaps, type Raw } from "./base";
import type { DockMark, LaneRefusal } from "./types";

const LINE = 2;

/** Below this a box piece isn't drawn (a host insets a box 2 px a side). */
export const MIN_BOX = 8;
/**
 * The striped end inside a box whose room partly fits, px: a cue that the neighbor there gives way, never a measure
 * (about 6 px drawn, inside a box a host insets 2 px).
 */
export const HATCH_END = 8;
/**
 * An edge lane's marks, its items as drawn (the held one included): a box over each free stretch at least the item's
 * length, less its refused stretches. Beside the held item the room left of its free stretch is a box from `besideMin`
 * (a pitch on a bar or a toolbar rail, where the item slides there by a spot a pitch over; the item's length in a
 * panel column), named `:before` or `:after` it so the box keeps its id while the item glides along the stretch. Room
 * that partly fits (from a pitch, shorter than the item; bars and toolbar rails, where its spot's landing is known): a
 * box over it with a striped end (`HATCH_END`) inside it at each side whose neighbor gives way. Room under a pitch
 * (none free but the edge's gap, at a lane's end too): a line at the middle of the gap. Only where a drop lands
 * (`lands(<before>|<after>)`: a spot between those two, or beside the held item): none beside fixed chrome nothing lands
 * next to. `items` are the drawn rects (`DockItemLayout.rect`) of the layout the marks lie in, so a mark never covers an
 * item: a growing title that fills its bar leaves no room beside it, and the place there is the line at its end.
 */
export function edgeMarks(
  lane: string,
  laneRect: Rect,
  axis: Axis,
  items: readonly { id: string; r: Rect }[],
  refused: readonly LaneRefusal[],
  itemLen: number,
  lands: (pair: string) => boolean,
  held: string,
  more: {
    readonly besideMin: number;
    readonly gap: number;
    /** The spot between `<before>|<after>`: where the item lands and the layout after its drop. */
    readonly landingOf: (pair: string) => { readonly landing: Rect; readonly layout: DockLayout } | undefined;
    /** Whether a neighbor `side` of a room gives way in `after`, the layout after a drop there (`givesWay`). */
    readonly givesWay: (id: string, side: "before" | "after", after: DockLayout) => unknown;
  },
): DockMark[] {
  const { besideMin } = more;
  /** The striped ends inside the box piece `[p, q]` of the room `[a, b]`, at the ends that touch a neighbor that gives way. */
  const hatches = (pair: string, a: number, b: number, p: number, q: number, gl: string | null, gr: string | null): void => {
    if (gl && Math.abs(p - a) < EPS) out.push({ id: `${lane}/hatch/${pair}:before`, kind: "hatch", rect: along(laneRect, axis, p, p + Math.min(HATCH_END, (q - p) / 2)), givesWay: gl });
    if (gr && Math.abs(q - b) < EPS) out.push({ id: `${lane}/hatch/${pair}:after`, kind: "hatch", rect: along(laneRect, axis, q - Math.min(HATCH_END, (q - p) / 2), q), givesWay: gr });
  };
  const heldAt = items.find((o) => o.id === held);
  const heldSpan: [number, number] | null = heldAt ? [lo(heldAt.r, axis), lo(heldAt.r, axis) + len(heldAt.r, axis)] : null;
  const out: DockMark[] = [];
  const start = lo(laneRect, axis);
  const end = start + len(laneRect, axis);
  const ends = [{ id: "^", a: start, b: start }, ...items.map((o) => ({ id: o.id, a: lo(o.r, axis), b: lo(o.r, axis) + len(o.r, axis) })), { id: "$", a: end, b: end }];
  const isRefused = (v: number): boolean => refused.some((f) => v >= f.along[0] && v <= f.along[1]);
  for (let i = 0; i + 1 < ends.length; i++) {
    // Kept inside the lane: an item drawn past its end (a rider, a lent edge) leaves no mark outside it.
    const a = clamp(ends[i]!.b, start, end);
    const b = clamp(ends[i + 1]!.a, start, end);
    const pair = `${ends[i]!.id}|${ends[i + 1]!.id}`;
    if (ends[i + 1]!.a < start - EPS || ends[i]!.b > end + EPS || !lands(pair)) continue;
    // Named by what it separates other than the held item (that is the held item's own place, and it moves): a mark
    // keeps its id while the held item hops past it.
    const left = ends[i]!.id === held ? (ends[i - 1]?.id ?? "^") : ends[i]!.id;
    const right = ends[i + 1]!.id === held ? (ends[i + 2]?.id ?? "$") : ends[i + 1]!.id;
    const named = `${left}|${right}`;
    // The room before or after the held item (the rest of the free stretch it lies in): a box from `besideMin`.
    const beside = ends[i + 1]!.id === held ? "before" : ends[i]!.id === held ? "after" : null;
    const min = beside ? Math.min(itemLen, besideMin) : itemLen;
    // The neighbors that give way when the item lands in this room (`givesWay`: it moves away, leaves the lane or steps
    // down to a shorter form), each a striped end (`HATCH_END`) inside the room's box at its side, whether or not the
    // room as seen is shorter than the item; where none does, the box is plain. Nothing is drawn on the neighbor. Not
    // beside the held item (its own place), not in a refused stretch.
    const spot = !beside && named === pair && items.length > 0 && !isRefused((a + b) / 2) ? more.landingOf(pair) : undefined;
    const gl = spot && left !== "^" && more.givesWay(left, "before", spot.layout) ? left : null;
    const gr = spot && right !== "$" && more.givesWay(right, "after", spot.layout) ? right : null;
    if (b - a < min - EPS) {
      // Room that partly fits (at least a pitch, shorter than the item): a box over the free room, its striped ends at
      // the neighbors that give way. Under a pitch, a line (below: no free room).
      if (spot && b - a >= besideMin - EPS) {
        // Less what a refused stretch takes, and never under the held item.
        let ps: [number, number][] = [[a, b]];
        for (const f of refused) ps = ps.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, f.along[0])], [Math.max(p, f.along[1]), q]]);
        if (heldSpan) ps = ps.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, heldSpan[0])], [Math.max(p, heldSpan[1]), q]]);
        ps = ps.filter(([p, q]) => q - p >= MIN_BOX - EPS);
        ps.forEach(([p, q], k) => {
          out.push({ id: `${lane}/box/${pair}${k ? `#${k}` : ""}`, kind: "box", rect: along(laneRect, axis, p, q) });
          hatches(pair, a, b, p, q, gl, gr);
        });
        if (ps.length > 0) continue;
      }
      // As thick as the gap allows, up to `LINE`: zero between items with no gap (the host strokes it). Also at an end
      // of the lane next to an item where nothing above draws it, unless refused there; none where the lane holds
      // nothing, and none beside the held item (its own edge, not a place).
      const t = Math.max(0, Math.min(LINE, b - a)) / 2;
      if (items.length > 0 && named === pair && !isRefused((a + b) / 2)) out.push({ id: `${lane}/line/${pair}`, kind: "line", rect: along(laneRect, axis, (a + b) / 2 - t, (a + b) / 2 + t) });
      continue;
    }
    // The free stretch less its refused parts: one box per piece the item still fits in.
    let pieces: [number, number][] = [[a, b]];
    for (const f of refused) pieces = pieces.flatMap(([p, q]) => [[p, Math.min(q, f.along[0])] as [number, number], [Math.max(p, f.along[1]), q] as [number, number]]).filter(([p, q]) => q - p > EPS);
    let k = 0;
    for (const [p, q] of pieces) {
      if (q - p < min - EPS) continue;
      // Beside the held item, named by its side of it; else the held item between two free stretches would name both
      // alike (the one after it is the second).
      const base = `${lane}/box/${named}${beside ? `:${beside}` : ""}${k++ ? `#${k - 1}` : ""}`;
      out.push({ id: out.some((m) => m.id === base) ? `${base}~2` : base, kind: "box", rect: along(laneRect, axis, p, q) });
      hatches(pair, a, b, p, q, gl, gr);
    }
  }
  return out;
}

/**
 * A virtual lane's marks: a box at each landing; where the held item is drawn over it, a line instead, along the
 * landing's side away from the item.
 */
export function virtualMarks(lane: string, spots: readonly Raw[], held: { rect: Rect; floating?: boolean } | undefined): DockMark[] {
  return spots.map((s) => {
    const l = s.landing;
    if (!held || held.floating || !overlaps(l, held.rect)) return { id: `${lane}/box/${s.id}`, kind: "box" as const, rect: l };
    const x = mid(held.rect, "x") < mid(l, "x") ? l.x + l.width : l.x;
    return { id: `${lane}/line/${s.id}`, kind: "line" as const, rect: rect(x, l.y, 0, l.height) };
  });
}
