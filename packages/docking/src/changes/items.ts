/** An item's own changes, where it lies: folded, used, kept, opened and closed. */
import { axesOf, foldedIndex, formsOf, isHandFolded, placingOf } from "../helpers";
import type { DockItem, DockState } from "../model";

export const withItem = (state: DockState, item: DockItem): DockState => ({ ...state, items: { ...state.items, [item.id]: item } });
export const itemOf = (state: DockState, id: string): DockItem | undefined => (Object.hasOwn(state.items, id) ? state.items[id] : undefined);

/**
 * Whether a hand fold of `id` means anything where it lies now: it has a folded form (a panel's `header`, a group's
 * `fold`; a fixed item on a `foldable` edge, a thumbnail anchor, its `rail` tile) among the forms of the axis it lies
 * along (its edge's, its float's orient; either when it lies nowhere). Where it is false, `foldItem(on)` changes nothing: a
 * host leaves the grip's double-click off. An item folded by hand can always be unfolded.
 */
export function canFold(state: DockState, id: string): boolean {
  const item = itemOf(state, id);
  if (!item || (item.fixed && !state.edges.some((e) => e.foldable === true && e.items.includes(id)))) return false;
  // A lent item folds as it is drawn: along the edge it shows in (`placingOf`).
  const edge = placingOf(state, id).edges.find((e) => e.items.includes(id));
  return axesOf(state, id).some((a) => foldedIndex(item, formsOf(item, a), edge) >= 0);
}

export function foldItem(state: DockState, id: string, on: boolean): DockState {
  const item = itemOf(state, id);
  // A fixed item folds only on an edge that allows it (`DockEdge.foldable`).
  if (!item || (item.fixed && !state.edges.some((e) => e.foldable === true && e.items.includes(id)))) return state;
  // Folded by hand (`from: 1`): solve draws it in its folded form on the axis it lies along (`startOf`), never one
  // step down the ladder. With no folded form there, a hand fold is nothing.
  if (on) return isHandFolded(state, id) || !canFold(state, id) ? state : withItem(state, { ...item, from: 1 });
  if (item.from === undefined) return state;
  const { from: _f, ...rest } = item;
  return withItem(state, rest);
}

/** The newest age in the state, plus one. */
const nextAge =(state: DockState): number => Object.values(state.items).reduce((m, it) => Math.max(m, Number.isFinite(it.used) ? it.used : 0), 0) + 1;

/**
 * The item made the newest (`used`: the newest age plus one). Idempotent: an item already strictly newer than every
 * other gives back the state itself, so a press on it changes nothing (a tie with another item is not newest, and
 * bumps). A drop's result is marked used the same way.
 */
export function markUsed(state: DockState, id: string): DockState {
  const item = itemOf(state, id);
  if (!item) return state;
  const age = (it: DockItem): number => (Number.isFinite(it.used) ? it.used : 0);
  if (Number.isFinite(item.used) && Object.values(state.items).every((it) => it.id === id || age(it) < item.used)) return state;
  return withItem(state, { ...item, used: nextAge(state) });
}

export function keepItem(state: DockState, id: string, on: boolean): DockState {
  const item = itemOf(state, id);
  if (!item || !!item.kept === on) return state;
  if (on) return withItem(state, { ...item, kept: true });
  const { kept: _k, ...rest } = item;
  return withItem(state, rest);
}

export function openItem(state: DockState, id: string): DockState {
  const item = itemOf(state, id);
  if (!item || !item.closed) return state;
  const { closed: _c, ...rest } = item;
  return withItem(state, rest);
}

export function closeItem(state: DockState, id: string): DockState {
  const item = itemOf(state, id);
  if (!item || item.closed || item.fixed) return state;
  return withItem(state, { ...item, closed: true });
}
