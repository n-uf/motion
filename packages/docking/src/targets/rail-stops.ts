/** Generation, a side's rail: docking folded into it (virtual, along y), and the held tile's own column in it. */
import { rect, type Rect } from "@n-uf/placement";
import { sideRings } from "../changes";
import { columnRoom, formsOf, isHandFolded, railDrawn, zoneOf } from "../helpers";
import { targetId, virtualEdgeId } from "../ids";
import type { DockEdge } from "../model";
import { railColumnSpec, slotAt, thickerThan } from "./edges";
import { EDGE_KINDS, RAIL_EDGE } from "./kinds";
import type { Ctx, DropResult, EdgeSpec, Slot } from "./model";
import { collapsesAt, railOuter, ringsOf } from "./sides";

/** The columns on the side's rail in ring order, each once: those with a drawn tile and those wholly in its ». */
function railColumns(c: Ctx, side: "left" | "right"): string[] {
  const out: string[] = [];
  for (const p of c.now.rails[side]?.stack.items ?? []) {
    const e = c.now.items[p.id]?.edge;
    if (e !== undefined && !out.includes(e)) out.push(e);
  }
  return out;
}

/**
 * A declared rail's one place under `foldedColumnDrop`: the end of its last folded column in ring order (one wholly in
 * the » too), its line at `y`. The item keeps its state: a collapsed one lands as the rail's last tile, an open one
 * opens that column, or there is no place.
 */
function railEnd(c: Ctx, side: "left" | "right", columns: readonly string[], y: number): Slot | null {
  const { state, rest, dragged } = c;
  const edge = [...columns].reverse().map((id) => rest.edges.find((e) => e.id === id)).find((e) => !!e);
  if (!edge) return null;
  const at = edge.items.filter((id) => zoneOf(rest.items[id]) === "start").length;
  const place = { kind: "gap" as const, edge: edge.id, zone: "start" as const, at };
  const collapsed = isHandFolded(state, dragged);
  const lands = ({ layout }: DropResult): boolean => {
    const me = layout.items[dragged]!;
    return !me.inMenu && (collapsed ? me.rail === side : me.edge === edge.id && !me.rail && !me.rides && !layout.edges[edge.id]?.folded);
  };
  return slotAt(c, "start", y, targetId(place), place, lands);
}

/**
 * The held tile's own column in the side's declared rail, as the edge of its own that it is (`railColumnSpec`): the
 * places a column drawn as a rail offers a tile of it (`gap:<edge>:<zone>:<at>`), over the column's own run of tiles
 * only. A tile keeps its place among its own tiles; the rest of the rail (other columns' tiles) stays the rail's stops',
 * which are home's for it. The gaps are real moves only where the tile stays a tile of this rail (a window too narrow
 * for that opens the column instead): there they are refused places, as for any slot that doesn't land. Its home slots
 * (the halves of the run's tiles beside the held one, which are home's as in any column) take the id of the rail's own
 * home stop (`rail`): the one home of the tile in the rail. The held tile's own interval is home's tile (`home:<id>`)
 * as everywhere, so the edge has no interval of its own (`own`, `holds`). Null where the tile is not in the side's rail,
 * or its column offers nothing. For a tile in the rail's » the gaps are refusals: an edge's slot never lands in a ».
 */
export function ownColumnRun(c: Ctx, side: "left" | "right", rail: EdgeSpec): EdgeSpec | null {
  const { state, now, dragged } = c;
  const me = now.items[dragged];
  const shown = now.rails[side];
  const edge = me?.rail === side ? state.edges.find((e) => e.id === me.edge) : undefined;
  const homeId = rail.slots.find((s) => s.home)?.id;
  if (!shown || !edge || homeId === undefined) return null;
  const tiles = shown.segments.filter((s) => s.edge === edge.id).map((s) => s.rect);
  if (tiles.length === 0) return null;
  const top = Math.min(...tiles.map((r) => r.y));
  const spec = railColumnSpec(c, edge, rect(shown.rect.x, top, shown.rect.width, Math.max(...tiles.map((r) => r.y + r.height)) - top));
  if (!spec) return null;
  const stays = ({ layout }: DropResult): boolean => layout.items[dragged]?.rail === side && layout.items[dragged].edge === edge.id;
  return { ...spec, own: null, holds: false, homePriority: EDGE_KINDS.railStop.priority, slots: spec.slots.map((s) => (s.home ? { ...s, id: homeId } : { ...s, ok: s.ok && stays(s.result) })) };
}

/**
 * The side's rail as an edge (virtual, along y): a slot before each folded column's segments and after the last, or,
 * with no rail shown, one slot `RAIL_EDGE` px deep where the rail lands (`railPlaces`); tiled as every edge is. The
 * stops lie where the user sees the rail; each counts its ring with the item lifted.
 */
export function railStops(c: Ctx, side: "left" | "right"): EdgeSpec | null {
  const { state, now, dragged } = c;
  const rail = now.rails[side];
  const placeRect = now.railPlaces[side];
  if (!placeRect) return null;
  const rings = ringsOf(c, side);
  const seenRings = sideRings(state.edges, side);
  const mine = state.edges.filter((e) => e.side === side).sort((a, b) => (seenRings.get(a.id) ?? 0) - (seenRings.get(b.id) ?? 0));
  const edgeOf = (id: string): DockEdge | undefined => mine.find((e) => e.id === id);
  const ringBefore = (id: string): number => {
    const e = edgeOf(id);
    return e ? rings.before(e) : 0;
  };
  const ringAfter = (id: string): number => {
    const e = edgeOf(id);
    return e ? rings.after(e) : 1;
  };
  const stops: { y: number; ring: number }[] = [];
  let zone: Rect;
  if (railDrawn(rail) && rail.segments.length === 0) {
    // Every member in the »: the rail is drawn all the same (its » key), and its one stop lies at the » entry's start,
    // last in ring order, as the end stop of a rail with tiles does.
    zone = rail.rect;
    const lastCol = railColumns(c, side).at(-1);
    stops.push({ y: rail.menu!.rect.y, ring: lastCol ? ringAfter(lastCol) : rings.count });
  } else if (railDrawn(rail)) {
    zone = rail.rect;
    const groups: { edge: string; y0: number; y1: number }[] = [];
    for (const s of rail.segments) {
      const g = groups[groups.length - 1];
      if (g && g.edge === s.edge) g.y1 = s.rect.y + s.rect.height;
      else groups.push({ edge: s.edge, y0: s.rect.y, y1: s.rect.y + s.rect.height });
    }
    for (const g of groups) stops.push({ y: g.y0, ring: ringBefore(g.edge) });
    // The end stop is drawn after the last drawn tile and is last in ring order: after the last column, one wholly in
    // the » too.
    const last = groups[groups.length - 1]!;
    stops.push({ y: last.y1, ring: ringAfter(railColumns(c, side).at(-1) ?? last.edge) });
  } else {
    const firstCol = mine.find((e) => e.column === true);
    // The outer `RAIL_EDGE` px from the side's outer edge: the window's (an inset's strip included), or flush after the
    // side's outside bars.
    const outer = railOuter(c, side);
    zone = rect(side === "left" ? outer : outer - RAIL_EDGE, placeRect.y, RAIL_EDGE, placeRect.height);
    stops.push({ y: placeRect.y, ring: firstCol ? rings.before(firstCol) : rings.count });
  }
  // Every stop is home while the item is folded here already. A rail that shows (occupied) offers its stops wherever the
  // item ends up collapsed at this side (`collapsesAt`: its tile, or a rider bar when the lifted item's column reopens
  // over it). With no rail shown, a stop is only the item folded into the rail: a thin band that would otherwise take
  // the side's edge from the column line for a panel that rides. Either way a stop lands drawn: never in the rail's »
  // (a rail too short to show one tile beside its entry draws only its », and its stop is a refusal).
  const ownRail = now.items[dragged]?.rail === side;
  const shown = railDrawn(rail);
  const lands = (r: DropResult): boolean => (shown ? collapsesAt(c, r, side) : r.layout.items[dragged]!.rail === side && !r.layout.items[dragged]!.inMenu && r.state !== c.state);
  const at = zone;
  // `foldedColumnDrop`: no stop changes the state of an item arriving here. A shown rail is one place, the end of its last
  // folded column; with none shown, only an item already collapsed has a stop.
  const arriving = state.foldedColumnDrop === "end" && !ownRail;
  // Its line: the » entry's start where the rail has one, else the rail's end.
  const end = arriving && shown ? railEnd(c, side, railColumns(c, side), rail.menu ? rail.menu.rect.y : at.y + at.height) : null;
  if (arriving && (shown ? !end : !isHandFolded(state, dragged))) return null;
  // The cap: a stop makes a new column (folded by hand), so a full side offers one only where it puts the item into a
  // column that exists (the end of the last folded column, above), or where every stop is home (the item folded here
  // already). It never makes a column there.
  if (!end && !ownRail && !columnRoom(c.rest, side)) return null;
  // No form of the item fits across the rail (its `width`): a refusal on a stop is for thickness, as on a real edge.
  const width = state.rails?.[side]?.width;
  const tooThick = width !== undefined && thickerThan(formsOf(state.items[dragged]!, "column"), width);
  return {
    id: virtualEdgeId("rail", side),
    edge: null,
    kind: "railStop",
    // The rail lies outside every edge on its side: laid first among them.
    lay: { phase: EDGE_KINDS.railStop.phase, side, at: -1 },
    vertical: true,
    zones: [{ zone: "start", a: at.y, b: at.y + at.height }],
    slots: end ? [end] : stops.map((s) => slotAt(c, "start", s.y, targetId({ kind: "rail", side, ring: s.ring }), { kind: "rail", side, ring: s.ring }, lands, ownRail)),
    refuse: () => (tooThick ? "too-thick" : "no-room"),
    own: null,
    holds: false,
    reserved: [],
    cards: [],
    across: () => [at.x, at.x + at.width],
    // A drawn rail owns its rect; where none shows, a thin band of its place at the side's outer boundary.
    owned: shown ? [at.x, at.x + at.width] : side === "left" ? [at.x, at.x + Math.min(at.width, EDGE_KINDS.railStop.place)] : [at.x + at.width - Math.min(at.width, EDGE_KINDS.railStop.place), at.x + at.width],
    ownedAlong: null,
    drawn: shown,
    marker: (s) => rect(at.x, s.result.layout.items[dragged]!.rect.y, at.width, 0),
  };
}
