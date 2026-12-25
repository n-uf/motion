/** An item moved to a place, and home: where a start state has it. */
import { namesZone, railColumnOf, zoneIn, zoneTakes } from "../helpers";
import type { DockEdge, DockItem, DockState, Zone } from "../model";
import { sideRings } from "./edges";
import { floatAt } from "./float";
import { insertColumn, insertSideBar } from "./insert";
import { itemOf, withItem } from "./items";
import { lengthOn, liftItem, nonNegative, roomOwner, withSpace, zoneAt } from "./lift";
import type { Place } from "./places";

/** The index in `edge.items` where the `at`-th item of `zone` is (or where the zone ends), by the zones items lie in. */
function insertIndex(state: DockState, edge: DockEdge, zone: Zone, at: number): number {
  const rank = { start: 0, center: 1, end: 2 } as const;
  const inZone = edge.items.map((id, i) => ({ id, i })).filter((x) => zoneAt(state, edge, x.id) === zone);
  const k = Math.min(Math.max(0, Math.floor(Number.isFinite(at) ? at : inZone.length)), inZone.length);
  if (k < inZone.length) return inZone[k]!.i;
  if (inZone.length > 0) return inZone[inZone.length - 1]!.i + 1;
  // An empty zone: after the last item of an earlier zone, else before the first of a later one.
  let idx = 0;
  edge.items.forEach((id, i) => {
    if (rank[zoneAt(state, edge, id)] < rank[zone]) idx = i + 1;
  });
  return idx;
}

export function moveTo(state: DockState, id: string, place: Place): DockState {
  return moveAmong(state, id, place, []);
}

/**
 * `moveTo`, with `others`: edges kept out of `state` that a new column's id must not repeat. A drop's result is made on
 * the state the window shows (its hidden edges left out), and its hidden edges are passed here.
 */
export function moveAmong(state: DockState, id: string, place: Place, others: readonly DockEdge[]): DockState {
  const item = itemOf(state, id);
  if (!item || item.fixed) return state;
  if (place.kind === "float") {
    const out = floatAt(state, id, place.rect);
    const anchor = place.anchor;
    // Left over content by the hand (`DockFloat.stays`): only with a rect of its own.
    const stays = place.stays === true && !anchor && !!place.rect;
    if ((!anchor && !stays) || out === state) return out;
    return { ...out, floats: out.floats.map((f) => (f.id === id ? (anchor ? { ...f, anchor } : { ...f, stays: true as const }) : f)) };
  }
  // A side with no declared rail: its rail is its outermost column that takes the kind (`railColumnOf`), the item docked
  // at the end of the zone it lies in there (its own where the column takes it there, else the first), folded by hand.
  // The rail names no zone: the item keeps its own.
  const railColumn = place.kind === "rail" ? railColumnOf(state, place.side, item.kind) : undefined;
  if (railColumn) {
    const docked = moveAmong(state, id, { edge: railColumn.id, at: Infinity }, others);
    return docked === state ? state : withItem(docked, { ...docked.items[id]!, from: Math.max(1, item.from ?? 0) });
  }
  if (place.kind === "sideBar") {
    const made = insertSideBar(liftItem(state, id), id, place.side, place.ring, place.zone, place.space, others);
    return made ?? state;
  }
  if (place.kind === "column" || place.kind === "rail") {
    if (place.kind === "rail" && !state.rails?.[place.side]?.accepts.includes(item.kind)) return state;
    // Its zone goes with it: `insertColumn` keeps it where the new column takes the kind there.
    // A new column keeps no bar space (`DockItem.space`).
    const { space: _space, ...unspaced } = item;
    const folded: DockItem = place.kind === "rail" ? { ...unspaced, from: Math.max(1, item.from ?? 0) } : unspaced;
    const made = insertColumn(withItem(liftItem(state, id), folded), id, place.side, place.ring, others);
    return made ?? state;
  }
  const edge = state.edges.find((e) => e.id === place.edge);
  // A hidden edge takes nothing, as one that doesn't take the kind.
  if (!edge || edge.hidden === true || !edge.accepts.includes(item.kind)) return state;
  // The zone asked for, else the one it lies in there (`zoneIn`: its own, or the first that takes its kind), must take
  // the kind (`zoneAccepts`). The item's zone is its own fact: a zone asked for becomes its `align` only where the edge
  // offers a choice (`namesZone`: more than one of its zones takes the kind). On a one-zone edge (a rail that takes the
  // kind at its start only) it docks in that zone and keeps its own.
  const zone = place.zone ?? zoneIn(edge, item);
  if (!zoneTakes(edge, zone, item.kind)) return state;
  // A dock move keeps the space it names, or none.
  const { space: _space, ...unspaced } = item;
  const { align: _drop, ...rest } = unspaced;
  const kept = Number.isFinite(place.space) && place.space! > 0 ? { space: place.space! } : {};
  const moved: DockItem = { ...(place.zone === undefined || !namesZone(edge, item.kind) ? unspaced : zone === "start" ? rest : { ...rest, align: zone }), ...kept };
  const lifted = withItem(liftItem(state, id), moved);
  const target = lifted.edges.find((e) => e.id === place.edge);
  // The item's own column, deleted when it was lifted out of it.
  if (!target) return state;
  const k = insertIndex(lifted, target, zone, place.at);
  const into = { ...target, items: [...target.items.slice(0, k), id, ...target.items.slice(k)] };
  const placed: DockState = { ...lifted, edges: lifted.edges.map((e) => (e === target ? into : e)) };
  // Docked into the room a placed neighbor keeps (`DockItem.space`): the dock consumes that room. The item lies flush
  // against its zone's own end of the room (its start in a start zone, its end in an end zone), or where its own `space`
  // puts it, and the neighbor keeps what is left, so it moves only by what the room lacks. A flush neighbor is pushed
  // along by the item.
  const owner = roomOwner(placed, into, k);
  if (!owner) return placed;
  const length = lengthOn(placed, into, id);
  if (length <= 0) return placed;
  const room = placed.items[owner]!.space ?? 0;
  return withSpace(placed, owner, room - (placed.items[id]!.space ?? 0) - length - nonNegative(into.gap));
}

/**
 * The place `start` (a state as it began: the host's start or reset state) gives an item, for Dock, Put back and Reset
 * position: its zone and place in the same edge (before the first item that followed it there and is still there), a
 * new column at its ring when its column is gone (a column under the same id that holds none of the start column's
 * items is another column), or its float rect (and anchor). Null when `start` places it nowhere
 * or in an edge `state` no longer has that isn't a column. `moveTo(state, id, place)` puts it there; a new column on a
 * side at its cap (`DockState.sideColumns`) it refuses, so Dock then leaves the item where it is.
 */
export function homeFor(state: DockState, id: string, start: DockState): Place | null {
  for (const e of start.edges) {
    const k = e.items.indexOf(id);
    if (k < 0) continue;
    const own = itemOf(start, id) ?? itemOf(state, id);
    // A dynamic column's or dynamic side bar's id is reused once it is pruned: the edge under that id is home only
    // while it still holds one of the start edge's items (the item itself, or another). Static edges match by id.
    const isDynamic = e.column === true || e.sideBar === true;
    const found = state.edges.find((x) => x.id === e.id);
    const here = found && (!isDynamic || found.items.some((x) => e.items.includes(x))) ? found : undefined;
    if (here) {
      // The zone it lies in there, by its start `align` (`zoneIn`); the others by where they lie.
      const zone = own ? zoneIn(here, own) : "start";
      const now = here.items.filter((x) => x !== id && zoneAt(state, here, x) === zone);
      const next = e.items.slice(k + 1).find((x) => now.includes(x));
      return { kind: "gap", edge: e.id, zone, at: next ? now.indexOf(next) : now.length };
    }
    // Its ring as the start state's side lay (no ties); `insertColumn` / `insertSideBar` keep it inside outer static edges.
    if (e.column === true && (e.side === "left" || e.side === "right")) return { kind: "column", side: e.side, ring: sideRings(start.edges, e.side).get(e.id) ?? e.ring };
    if (e.sideBar === true && (e.side === "left" || e.side === "right")) {
      const zone = own ? zoneIn(e, own) : undefined;
      return {
        kind: "sideBar",
        side: e.side,
        ring: sideRings(start.edges, e.side).get(e.id) ?? e.ring,
        ...(zone !== undefined ? { zone } : {}),
        ...(own?.space !== undefined && own.space > 0 ? { space: own.space } : {}),
      };
    }
    return null;
  }
  const f = start.floats.find((x) => x.id === id);
  if (f) return { kind: "float", rect: f.rect, ...(f.anchor ? { anchor: f.anchor } : f.stays ? { stays: true as const } : {}) };
  return null;
}

/**
 * Dock, Put back and Reset position: the item where `start` (the loaded state) has it, fold included. It goes to
 * `homeFor`'s place and takes `start`'s `from` (unfolded when `start` has none), so a "Move to › rail" (which folds it)
 * followed by Dock brings it back open. The state given back unchanged when `start` places it nowhere.
 */
export function dockHome(state: DockState, id: string, start: DockState): DockState {
  const place = homeFor(state, id, start);
  if (!place) return state;
  // An item already at its home place (the only item of its own column, which `moveTo` can't re-dock into) keeps its
  // place and still takes the start fold.
  const moved = moveTo(state, id, place);
  const item = itemOf(moved, id);
  if (!item) return state;
  // Home names no zone of its own: the item takes `start`'s zone (`align`) back, as its fold.
  const was = itemOf(start, id);
  const from = was?.from;
  let out = item;
  if (was && out.align !== was.align) {
    const { align: _a, ...plain } = out;
    out = was.align === undefined ? plain : { ...plain, align: was.align };
  }
  if (out.from !== from) {
    const { from: _f, ...plain } = out;
    out = from === undefined ? plain : { ...plain, from };
  }
  return out === item ? moved : withItem(moved, out);
}
