/** Edges as a list: a side's rings, the dynamic ones left empty deleted, columns merged under the cap, one resized or moved to the other side. */
import { axisOf, capOf, columnRoom, isSideColumn, railModeOf, sideColumnCap, sideColumnCount } from "../helpers";
import { RAIL_MODES, type DockEdge, type DockState, type RailMode, type Side } from "../model";

/** The side's edges with their rings closed up to 0, 1, 2… in their order (ring, then list order). */
export function closeRings(edges: readonly DockEdge[], sides: ReadonlySet<string>): DockEdge[] {
  const out = [...edges];
  for (const side of sides) {
    const idx = out.map((e, i) => ({ e, i })).filter((x) => x.e.side === side);
    idx.sort((a, b) => (a.e.ring === b.e.ring ? a.i - b.i : a.e.ring < b.e.ring ? -1 : 1));
    idx.forEach((x, ring) => {
      if (x.e.ring !== ring) out[x.i] = { ...x.e, ring };
    });
  }
  return out;
}

/** Dynamic columns and dynamic side bars left with no item are deleted, and their sides' rings closed up. */
export function prune(state: DockState): DockState {
  const gone = state.edges.filter((e) => (e.column === true || e.sideBar === true) && e.items.length === 0);
  if (gone.length === 0) return state;
  const sides = new Set(gone.map((e) => e.side));
  return { ...state, edges: closeRings(state.edges.filter((e) => !gone.includes(e)), sides) };
}

/**
 * Each side's columns (`isSideColumn`) past `max` merged into its `max`-th column (by ring), for the cap
 * (`DockState.sideColumns`): the `max − 1` outermost stay as they are; the `max`-th keeps its id and its options (its
 * `size` among them) and takes the inner columns' items after its own, by ring, each column's order kept; the others are
 * deleted and the side's rings closed up. It goes by position only, never by use, so it gives the same result each time.
 * Items move whole: no item's `used` or `kept` changes. A side with `max` columns or fewer is unchanged; the same state
 * comes back when nothing merges.
 *
 * `max` is read as the cap is (`sideColumnCap`); left out, it is the cap the state declares, or 1 with none declared.
 * With `max` 1 it merges each side into its outermost column. A host calls it as it reads a stored layout, so what it
 * stores is what it shows and what a drag reads, and again when it lowers the cap: lowering it merges nothing by itself.
 *
 * The merged column is drawn as any column is: at its `size` where the user set one, else as wide as its widest open
 * item asks (its stack's width), so with no `size` it can draw wider than it did before the merge.
 */
export function mergeSideColumns(state: DockState, max?: number): DockState {
  const declared = sideColumnCap(state);
  const cap = max === undefined ? (declared === Infinity ? 1 : declared) : capOf(max);
  let edges = [...state.edges];
  const sides = new Set<string>();
  for (const side of ["left", "right"] as const) {
    const cols = edges.filter((e) => e.side === side && isSideColumn(state, e)).sort((a, b) => a.ring - b.ring);
    if (cols.length <= cap) continue;
    const keep = cols[cap - 1]!;
    const rest = cols.slice(cap);
    const merged: DockEdge = { ...keep, items: [...keep.items, ...rest.flatMap((e) => e.items)] };
    edges = edges.filter((e) => !rest.includes(e)).map((e) => (e === keep ? merged : e));
    sides.add(side);
  }
  return sides.size === 0 ? state : { ...state, edges: closeRings(edges, sides) };
}

/**
 * The rings of a side's edges as they lie, outer first, 0 up with no ties (by ring, then by their order in the state):
 * the numbers column, side-bar and rail places count in.
 */
export function sideRings(edges: readonly DockEdge[], side: string): Map<string, number> {
  return new Map(closeRings(edges, new Set([side])).filter((e) => e.side === side).map((e) => [e.id, e.ring]));
}

/** The user's size across an edge; a size that isn't finite clears it. */
export function resizeEdge(state: DockState, edgeId: string, size: number): DockState {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge) return state;
  if (!Number.isFinite(size)) {
    if (edge.size === undefined) return state;
    const { size: _s, ...rest } = edge;
    return { ...state, edges: state.edges.map((e) => (e === edge ? rest : e)) };
  }
  return { ...state, edges: state.edges.map((e) => (e === edge ? { ...e, size } : e)) };
}

/**
 * The side's rails show their items as `mode` (`DockState.railModes`): their titles while they fit, or their tiles only.
 * Unchanged for a side other than left or right, an unknown mode, or the mode the side has already.
 */
export function setRailMode(state: DockState, side: "left" | "right", mode: RailMode): DockState {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- same check as the type, kept for JavaScript callers passing another side
  if ((side !== "left" && side !== "right") || !RAIL_MODES.includes(mode) || railModeOf(state, side) === mode) return state;
  return { ...state, railModes: { ...state.railModes, [side]: mode } };
}

/**
 * The edge moved to the other side of its axis (left ⇄ right, top ⇄ bottom), as its side's outermost edge: ring 0, before
 * that side's other edges (whose rings close up behind it; the side it left closes up too). Its items, size and options
 * go with it. Unchanged for an unknown edge, the side it is on, or a side across its axis, and for an edge that would be
 * a column there (`isSideColumn`) on a side that holds its cap of columns already (`DockState.sideColumns`). Like every change it does not
 * tick the use clock: a host that moves an edge by hand calls `markUsed()` on its items afterwards, as a drop does.
 */
export function setSide(state: DockState, edgeId: string, side: Side): DockState {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge || edge.side === side || axisOf(edge.side) !== axisOf(side)) return state;
  const moved: DockEdge = { ...edge, side, ring: 0 };
  const others = state.edges.filter((e) => e !== edge).map((e) => (e.side === side ? { ...e, ring: e.ring + 1 } : e));
  const after: DockState = { ...state, edges: closeRings([moved, ...others], new Set([edge.side, side])) };
  // The cap (`DockState.sideColumns`): an edge that is a column where it arrives goes only to a side with room for one.
  if ((side === "left" || side === "right") && sideColumnCount(after, side) > sideColumnCount(state, side) && !columnRoom(state, side)) return state;
  return after;
}
