/** The lanes over one layout of the drag: every lane's marks in it, and a held lane's stretches cut in it. */
import type { Axis } from "@n-uf/placement";
import type { DockLayout, DockState } from "../model";
import type { Base } from "./base";
import { laneFrom } from "./lane";
import { MIN_BOX } from "./marks";
import { marksLess, settle } from "./settle";
import type { DockMark, DockSpot, EmptyLanes } from "./types";
import { laneRectOver } from "./zones";

/** A lane's id with its marks in one layout. */
export interface LaneMarks {
  readonly lane: string;
  readonly axis: Axis;
  readonly marks: readonly DockMark[];
}

/**
 * Every lane's marks in the one layout `layout` (internal to the package): each lane laid out over `layout` as drawn
 * there, the held item drawn where `layout` draws it on an edge (`held`: a spot's layout) or nowhere (the layout as seen,
 * at rest; a float's), each neighbor's giving way judged in `layout` itself, every mark clipped to its lane's rect over
 * `layout` (decision 0002), and the corners settled between the lanes as `layout` draws them. Held on a sliding spot
 * (`"slide"`), the room beside the item is a box from `MIN_BOX`: the item lands anywhere in it, so any room is a place.
 */
export function marksIn(
  base: Base,
  state: DockState,
  dragged: string,
  layout: DockLayout,
  held: false | "spot" | "slide",
  emptyLanes: EmptyLanes | undefined,
  heldLane?: string,
): LaneMarks[] {
  const heldItem = held ? layout.items[dragged] : undefined;
  const on = heldItem && !heldItem.floating && !heldItem.inMenu ? heldItem.edge : undefined;
  const built = base.lanes.flatMap((l) => {
    const raws = base.raws.get(l.id);
    if (!raws) return [];
    const sb = raws[0]?.sideBar;
    const isHeldSideBar = !!sb && held !== false && l.id === heldLane && on !== undefined && !!layout.edges[on];
    const showsHeld = l.id === on || isHeldSideBar;
    const again = laneFrom(
      l.id,
      raws,
      layout,
      base.seen,
      dragged,
      base.refusals,
      base.halves.has(l.id),
      base.held,
      base.marking,
      showsHeld,
      showsHeld && held === "slide" ? MIN_BOX : undefined,
      isHeldSideBar ? on : undefined,
    );
    if (!again) return [];
    const over = isHeldSideBar ? layout.edges[on]!.rect : sb ? sb.rect : laneRectOver(raws, layout, base.marking).rect;
    return [{ lane: again, over, heldEdge: isHeldSideBar ? on : undefined }];
  });
  const over = built.map(({ lane, over: r }) => ({ ...lane, rect: r, hits: [r] }));
  const settled = built.map(({ lane, over: r, heldEdge }) => {
    const s = settle(lane, layout, state, dragged, over, emptyLanes, r, heldEdge);
    return { lane: s.id, axis: s.axis, marks: s.marks, heldEdge };
  });
  return newColumnsGiveWay(settled, (s) => s.heldEdge ?? s.lane, state).map(({ lane, axis, marks }) => ({ lane, axis, marks }));
}

/**
 * A lane of no edge (a new column beside one) marks its landing in its own layout, the layout that creates it: it gives
 * way to the marks of the lanes the layout lays out, so every lane's marks share that one layout's room.
 */
export function newColumnsGiveWay<L extends { readonly axis: Axis; readonly marks: readonly DockMark[] }>(ls: readonly L[], idOf: (l: L) => string, state: DockState): L[] {
  const hasEdge = (id: string): boolean => state.edges.some((e) => e.id === id);
  // (Not the lines: a joint between two panels lies across the room the new column takes as its column moves aside.)
  const laid = ls.filter((l) => hasEdge(idOf(l))).flatMap((l) => l.marks.filter((m) => m.kind !== "line").map((m) => m.rect));
  return ls.map((l) => (hasEdge(idOf(l)) ? l : { ...l, marks: marksLess(l.marks, l.axis, laid) }));
}

/** The lane `id`'s spots with their stretches cut in `layout` (a panel column by halves of what `layout` draws), or null. Internal. */
export function spotsIn(base: Base, id: string, layout: DockLayout, dragged: string): readonly DockSpot[] | null {
  const raws = base.raws.get(id);
  return raws ? (laneFrom(id, raws, layout, base.seen, dragged, base.refusals, base.halves.has(id), base.held, base.marking)?.spots ?? null) : null;
}
