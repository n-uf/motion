/** New edges: a dynamic column or side bar made from its side's template, at a ring its side's static edges allow. */
import { columnFromTemplate, columnRoom, isSideColumn, namesZone, sideBarFromTemplate, zoneIn, zoneTakes } from "../helpers";
import { isReservedEdgeId } from "../ids";
import type { DockEdge, DockItem, DockState, Zone } from "../model";
import { closeRings } from "./edges";
import { withItem } from "./items";

/**
 * A new column edge from the side's template, or null when the side has none or it doesn't take the kind. Its id is
 * chosen against the state's edges and `others`: edges kept out of `state` (its hidden ones, when `state` is what the
 * window shows), so it never repeats an id the stored state has.
 */
function newColumn(state: DockState, side: "left" | "right", kind: string, ring: number, items: readonly string[], others: readonly DockEdge[]): DockEdge | null {
  const t = state.columns?.[side];
  if (!t || !t.accepts.includes(kind)) return null;
  const taken = new Set([...state.edges, ...others].map((e) => e.id));
  let n = 0;
  while (taken.has(`${side}-${n}`)) n++;
  return columnFromTemplate(t, `${side}-${n}`, side, ring, items);
}

/**
 * A new dynamic vertical side bar from the side's template (`DockState.sideBars[side]`), or null when the side has
 * none or it doesn't take the kind. Its id avoids the state's edges, hidden `others`, and reserved virtual edge ids.
 */
function newSideBar(state: DockState, side: "left" | "right", kind: string, ring: number, items: readonly string[], others: readonly DockEdge[]): DockEdge | null {
  const t = state.sideBars?.[side];
  if (!t || !t.accepts.includes(kind)) return null;
  const taken = new Set([...state.edges, ...others].map((e) => e.id));
  let n = 0;
  while (taken.has(`${side}-bar-${n}`) || isReservedEdgeId(`${side}-bar-${n}`)) n++;
  return sideBarFromTemplate(t, `${side}-bar-${n}`, side, ring, items);
}

/** The first ring a new column may take on `side`: inside every static edge outer to the side's dynamic edges. */
function columnFloor(edges: readonly DockEdge[], side: string): number {
  const mine = edges.filter((e) => e.side === side).sort((a, b) => a.ring - b.ring);
  let n = 0;
  while (n < mine.length && mine[n]!.column !== true && mine[n]!.sideBar !== true) n++;
  // With no dynamic edge, every static edge on the side is outer to the new one.
  return n;
}

/**
 * The first ring a new dynamic side bar may take on `side`: allows docking outer to static panel columns
 * (`isSideColumn`) and dynamic edges while staying inner to static anchors and static outer side bars.
 */
function sideBarFloor(state: DockState, edges: readonly DockEdge[], side: string): number {
  const mine = edges.filter((e) => e.side === side).sort((a, b) => a.ring - b.ring);
  let n = 0;
  while (n < mine.length && mine[n]!.sideBar !== true && mine[n]!.column !== true && !isSideColumn(state, mine[n]!)) n++;
  return n;
}

/**
 * `state` with a new dynamic vertical side bar holding `id` at `ring` on `side` (already lifted out). Does not check
 * `sideColumnCap` / `columnRoom`.
 */
export function insertSideBar(
  state0: DockState,
  id: string,
  side: "left" | "right",
  ring: number,
  zone: Zone | undefined,
  space: number | undefined,
  others: readonly DockEdge[],
): DockState | null {
  const state: DockState = { ...state0, edges: closeRings(state0.edges, new Set([side])) };
  const item = state.items[id]!;
  const kind = item.kind;
  const mine = state.edges.filter((e) => e.side === side);
  const floor = sideBarFloor(state, state.edges, side);
  const r = Math.max(floor, Math.min(Number.isNaN(ring) ? Infinity : Math.floor(ring), mine.length === 0 ? 0 : Math.max(...mine.map((e) => e.ring)) + 1));
  const bar = newSideBar(state, side, kind, r, [id], others);
  if (!bar) return null;
  const z = zone ?? zoneIn(bar, item);
  if (!zoneTakes(bar, z, kind)) return null;
  const { space: _space, ...unspaced } = item;
  const { align: _drop, ...rest } = unspaced;
  const kept = Number.isFinite(space) && space! > 0 ? { space: space! } : {};
  const moved: DockItem = { ...(zone === undefined || !namesZone(bar, kind) ? unspaced : z === "start" ? rest : { ...rest, align: z }), ...kept };
  const shifted = state.edges.map((e) => (e.side === side && e.ring >= r ? { ...e, ring: e.ring + 1 } : e));
  return withItem({ ...state, edges: closeRings([...shifted, bar], new Set([side])) }, moved);
}

/**
 * `state` with a new column holding `id` at `ring` on `side` (already lifted out). The side's rings are made distinct
 * first; static edges keep their place, so a new column goes no further out than just inside the static edges outer to
 * the side's dynamic columns (a bar or an anchor at the window edge stays there).
 */
export function insertColumn(state0: DockState, id: string, side: "left" | "right", ring: number, others: readonly DockEdge[]): DockState | null {
  // The cap (`DockState.sideColumns`): a side that holds its cap of columns with the item lifted gains none.
  if (!columnRoom(state0, side)) return null;
  const state: DockState = { ...state0, edges: closeRings(state0.edges, new Set([side])) };
  const kind = state.items[id]!.kind;
  const mine = state.edges.filter((e) => e.side === side);
  const floor = columnFloor(state.edges, side);
  const r = Math.max(floor, Math.min(Number.isNaN(ring) ? Infinity : Math.floor(ring), mine.length === 0 ? 0 : Math.max(...mine.map((e) => e.ring)) + 1));
  const col = newColumn(state, side, kind, r, [id], others);
  if (!col) return null;
  // A kind never opens a column on its own unless the column's start zone takes it (a group never opens a panel column
  // whose tray is its end zone).
  if (!zoneTakes(col, "start", kind)) return null;
  // The item keeps its own zone (`align`): it lies in it where the new column takes it there, else in the first zone
  // that does (`zoneIn`), as in any edge.
  const shifted = state.edges.map((e) => (e.side === side && e.ring >= r ? { ...e, ring: e.ring + 1 } : e));
  return { ...state, edges: closeRings([...shifted, col], new Set([side])) };
}
