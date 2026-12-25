/** The state as the window shows it: its hidden edges left out, the items they lend shown elsewhere, and back again. */
import type { DockEdge, DockItem, DockState } from "../model";
import { edgeTakes, zoneIn, zoneOf } from "./zones";

/** The state as the window shows it, and what it lent: see `viewOf`. */
export interface StateView {
  /** The state the window shows: no hidden edge; the items a hidden edge lends at the end of the edge it shows them in. */
  readonly view: DockState;
  /** Each lent item's hidden edge, by item id. */
  readonly lent: ReadonlyMap<string, string>;
  /** Hidden edges whose `showIn` is ignored: it names the edge itself, no edge, another hidden edge, a dynamic column, or a dynamic side bar. */
  readonly ignored: readonly string[];
  /** The items the view shows in a zone other than their own (`zoneIn`): their stored `align` is not where they lie. */
  readonly rezoned: ReadonlySet<string>;
}

/**
 * Whether a hidden edge's `showIn` names an edge it can lend its items to: another static edge of the state, not
 * hidden. A dynamic column (`column: true`) or dynamic side bar (`sideBar: true`) never is: drops make and delete those.
 */
const showInOf = (state: DockState, e: DockEdge): DockEdge | undefined => {
  if (e.hidden !== true || e.showIn === undefined) return undefined;
  const to = state.edges.find((x) => x.id === e.showIn);
  return to && to !== e && to.hidden !== true && to.column !== true && to.sideBar !== true ? to : undefined;
};

/**
 * The state as the window shows it (`DockEdge.hidden`, `DockEdge.showIn`): its hidden edges left out, and the items of a hidden
 * edge that names `showIn` lent to that edge, after its own items, each that edge takes the kind of (`edgeTakes`; a
 * fixed item never). Every docked item, lent or not, lies in the zone `zoneIn` gives it: its own where its edge takes
 * it there, else the first zone that does (the view's `align`; the stored one is unchanged). The same object when nothing
 * is hidden and every item lies in its own zone.
 */
export function viewOf(state: DockState): StateView {
  const lent = new Map<string, string>();
  const ignored: string[] = [];
  const added = new Map<string, string[]>();
  const hidden = state.edges.some((e) => e.hidden === true);
  if (hidden) {
    for (const e of state.edges) {
      if (e.hidden !== true || e.showIn === undefined) continue;
      const to = showInOf(state, e);
      if (!to) {
        ignored.push(e.id);
        continue;
      }
      for (const id of e.items) {
        const item = Object.hasOwn(state.items, id) ? state.items[id] : undefined;
        if (!item || item.fixed || lent.has(id) || to.items.includes(id) || !edgeTakes(to, item.kind)) continue;
        lent.set(id, e.id);
        added.set(to.id, [...(added.get(to.id) ?? []), id]);
      }
    }
  }
  const edges = hidden ? state.edges.filter((e) => e.hidden !== true).map((e) => (added.has(e.id) ? { ...e, items: [...e.items, ...added.get(e.id)!] } : e)) : state.edges;
  // Each docked item in the zone it lies in.
  const rezoned = new Set<string>();
  let items: Record<string, DockItem> | undefined;
  for (const e of edges) {
    for (const id of e.items) {
      const item = Object.hasOwn(state.items, id) ? state.items[id] : undefined;
      if (!item) continue;
      const zone = zoneIn(e, item);
      if (zone === zoneOf(item)) continue;
      const { align: _a, ...plain } = item;
      items ??= { ...state.items };
      items[id] = zone === "start" ? plain : { ...plain, align: zone };
      rezoned.add(id);
    }
  }
  if (!hidden && !items) return { view: state, lent, ignored, rezoned };
  return { view: { ...state, edges, ...(items ? { items } : {}) }, lent, ignored, rezoned };
}

/** Whether item `id` lies in a hidden edge. */
export const inHiddenEdge = (state: DockState, id: string): boolean => state.edges.some((e) => e.hidden === true && e.items.includes(id));

/**
 * `shown`, a state made from `viewOf(state).view` (a drop's result), with `state`'s hidden edges put back where they
 * stood in its edge list, holding their items. The items they lent go back to them, as they were, unless `moved` is
 * one of them: the item a drop committed somewhere, which keeps its new place and leaves its hidden edge. On a side whose
 * shown edges are those it had, nothing is renumbered. On a side where a column was made or removed, each hidden edge
 * goes back by its own ring, before the first shown edge that lay further in than it did, and the side is numbered again
 * from 0 in that order.
 *
 * Every item the view laid out in a zone other than its own (`rezoned`) keeps its stored `align`; so does `moved`, the
 * item a drop committed, unless the drop named a zone (`zoned`: a gap in an edge), whose zone it then takes.
 */
export function withHiddenOf(state: DockState, shown: DockState, lent: ReadonlyMap<string, string> = new Map(), moved?: string, zoned = false, rezoned: ReadonlySet<string> = new Set()): DockState {
  if (shown === state) return shown;
  // The lent items that stay lent: out of the edges they were shown in, back into their hidden edges.
  const back = [...lent.keys()].filter((id) => id !== moved);
  const edges = shown.edges.filter((e) => e.hidden !== true).map((e) => (back.some((id) => e.items.includes(id)) ? { ...e, items: e.items.filter((id) => !back.includes(id)) } : e));
  state.edges.forEach((e, i) => {
    if (e.hidden !== true) return;
    const own = moved !== undefined && lent.get(moved) === e.id ? { ...e, items: e.items.filter((id) => id !== moved) } : e;
    edges.splice(Math.min(i, edges.length), 0, own);
  });
  const items: Record<string, DockItem> = back.length > 0 ? { ...shown.items, ...Object.fromEntries(back.map((id) => [id, state.items[id]!])) } : { ...shown.items };
  // The item's zone is its own fact: only a drop that names a zone changes it.
  const keep = new Set([...rezoned].filter((id) => !back.includes(id) && !(id === moved && zoned)));
  if (moved !== undefined && !zoned) keep.add(moved);
  for (const id of keep) {
    const was = Object.hasOwn(state.items, id) ? state.items[id] : undefined;
    const now = Object.hasOwn(items, id) ? items[id] : undefined;
    if (!was || !now || now.align === was.align) continue;
    const { align: _a, ...plain } = now;
    items[id] = was.align === undefined ? plain : { ...plain, align: was.align };
  }
  const ringBefore = new Map(state.edges.filter((e) => e.hidden !== true).map((e) => [e.id, e.ring]));
  for (const side of new Set(state.edges.filter((e) => e.hidden === true).map((e) => e.side))) {
    const was = state.edges.filter((e) => e.side === side && e.hidden !== true).map((e) => e.id).sort();
    const now = edges.filter((e) => e.side === side && e.hidden !== true);
    if (now.length === was.length && now.every((e) => was.includes(e.id) && e.ring === ringBefore.get(e.id))) continue;
    const order = [...now].sort((a, b) => a.ring - b.ring || edges.indexOf(a) - edges.indexOf(b));
    for (const h of edges.filter((e) => e.side === side && e.hidden === true).sort((a, b) => a.ring - b.ring)) {
      const k = order.findIndex((e) => e.hidden !== true && (ringBefore.get(e.id) ?? -Infinity) > h.ring);
      order.splice(k < 0 ? order.length : k, 0, h);
    }
    order.forEach((e, ring) => {
      if (e.ring !== ring) edges[edges.indexOf(e)] = { ...e, ring };
    });
  }
  return { ...shown, edges, items };
}

/**
 * The state as it places item `id`: the window's (`viewOf`) when a hidden edge lends it to another edge, so its edge is
 * the one `solve` draws it in; else `state` itself.
 */
export function placingOf(state: DockState, id: string): DockState {
  if (!state.edges.some((e) => e.hidden === true && e.showIn !== undefined && e.items.includes(id))) return state;
  const { view, lent } = viewOf(state);
  return lent.has(id) ? view : state;
}
