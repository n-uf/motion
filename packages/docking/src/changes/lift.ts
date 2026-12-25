/** An item lifted out of its edge or float, with the room it kept given back to its stretch. */
import { axisOf, zoneIn } from "../helpers";
import type { DockEdge, DockState, Zone } from "../model";
import { solve } from "../solve";
import { prune } from "./edges";
import { itemOf } from "./items";

/**
 * The state with the item out of every edge and every float (a dynamic column it leaves empty is deleted). The room it
 * held goes back to its stretch: the first placed item past it, away from its zone's own end (`DockItem.space`), takes
 * it back, so it stays where it was drawn; the flush items between close up toward the zone's own end. (While the edge
 * has spare length to give every room; a squeezed edge, or items stepping up to wider forms, may shift it by a few px.)
 */
export function liftItem(state: DockState, id: string): DockState {
  const inEdge = state.edges.some((e) => e.items.includes(id));
  const inFloat = state.floats.some((f) => f.id === id);
  if (!inEdge && !inFloat) return state;
  let s = state;
  const from = state.edges.find((e) => e.items.includes(id));
  const owner = from ? roomOwner(state, from, from.items.indexOf(id)) : undefined;
  if (from && owner) {
    const length = lengthOn(state, from, id);
    if (length > 0) s = withSpace(s, owner, (state.items[owner]!.space ?? 0) + (state.items[id]?.space ?? 0) + length + nonNegative(from.gap));
  }
  return prune({
    ...s,
    edges: inEdge ? s.edges.map((e) => (e.items.includes(id) ? { ...e, items: e.items.filter((x) => x !== id) } : e)) : s.edges,
    floats: inFloat ? s.floats.filter((f) => f.id !== id) : s.floats,
  });
}

/**
 * The placed item that absorbs a change at `edge.items[k]`: away from the zone's own end (after the item in a start
 * zone, before it in an end zone), past the flush items that follow it, the first that keeps room (`DockItem.space`:
 * before an item in a start zone, after it in an end zone). The flush items between move with the change; the room
 * owner's room takes it, so it stays where it is. None in a center zone or where no placed item follows in the zone.
 */
export function roomOwner(state: DockState, edge: DockEdge, k: number): string | undefined {
  const id = edge.items[k];
  if (id === undefined) return undefined;
  const zone = zoneAt(state, edge, id);
  if (zone === "center") return undefined;
  const step = zone === "start" ? 1 : -1;
  // The edge's list may hold zones in any order (the solver sorts by zone): another zone's items, and closed items
  // (they take no room), are passed over.
  for (let j = k + step; j >= 0 && j < edge.items.length; j += step) {
    const nb = edge.items[j]!;
    if (zoneAt(state, edge, nb) !== zone || state.items[nb]?.closed) continue;
    if ((state.items[nb]?.space ?? 0) > 0) return nb;
  }
  return undefined;
}

/** The item's length along `edge` as `state` lays it out (0 where it isn't drawn on that edge). */
export function lengthOn(state: DockState, edge: DockEdge, id: string): number {
  const it = solve(state).items[id];
  if (!it || it.inMenu || it.edge !== edge.id) return 0;
  return axisOf(edge.side) === "column" ? it.rect.height : it.rect.width;
}

export const nonNegative = (n: number | undefined): number => (Number.isFinite(n) && n! > 0 ? n! : 0);

/** The state with the item keeping `space` (none at 0 or less). */
export function withSpace(state: DockState, id: string, space: number): DockState {
  const { space: _old, ...bare } = state.items[id]!;
  return { ...state, items: { ...state.items, [id]: space > 1e-6 ? { ...bare, space } : bare } };
}

/** The zone item `id` lies in on `edge` (`zoneIn`); its own when it is unknown. */
export const zoneAt = (state: DockState, edge: DockEdge, id: string): Zone => {
  const it = itemOf(state, id);
  return it ? zoneIn(edge, it) : "start";
};
