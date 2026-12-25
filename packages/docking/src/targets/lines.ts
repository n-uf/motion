/**
 * Generation, the lines of a side (virtual, along x): a new column on each column line, a new side bar on each boundary,
 * tiled as every edge is. Each line's edge says which line it is (`EdgeSpec.beside`).
 */
import { EPS, clamp, rect, type Rect } from "@n-uf/placement";
import { sideRings } from "../changes";
import { columnRoom, edgeTakes, formsOf, isSideBar, isSideColumn, railDrawn, viewOf } from "../helpers";
import { targetId, virtualEdgeId } from "../ids";
import type { DockEdge, DockLayout, DockState } from "../model";
import { slotAt, thickerThan } from "./edges";
import { EDGE_KINDS, RAIL_EDGE } from "./kinds";
import type { ColumnLine, Ctx, EdgeSpec, DropResult, Slot, Span } from "./model";
import { railOuter, ringsOf } from "./sides";

/** Whether any drawn edge on `side` lies outside `x` (closer to the window's edge). */
function hasDrawnOutside(now: DockLayout, side: "left" | "right", x: number): boolean {
  return Object.values(now.edges).some((e) => e.side === side && e.rect.width > 0 && e.rect.height > 0 && (side === "left" ? e.rect.x + e.rect.width <= x + EPS : e.rect.x >= x - EPS));
}

/** Open drawn vertical panel columns on `side` matching `pick`, sorted by ring ascending. */
function openColsOn(state: DockState, now: DockLayout, side: "left" | "right", pick: (e: DockEdge) => boolean): { edge: DockEdge; r: Rect; ring: number }[] {
  const seenRings = sideRings(state.edges, side);
  return state.edges
    .filter((e) => e.side === side && pick(e))
    .map((edge) => ({ edge, l: now.edges[edge.id], ring: seenRings.get(edge.id) ?? edge.ring }))
    .filter((x) => x.l && !x.l.folded && !x.l.rides && x.l.cross > 0)
    .sort((a, b) => a.ring - b.ring)
    .map((x) => ({ edge: x.edge, r: x.l!.rect, ring: x.ring }));
}

/**
 * Band placement for a virtual side line at `x`: inward from the window edge (or after `RAIL_EDGE` when `railFirst`)
 * when outermost with no drawn edge outside it, else centered at `x` with owned width `ownedW` and reach `reach`.
 */
function virtualLineBand(
  c: Ctx,
  side: "left" | "right",
  x: number,
  isOuter: boolean,
  railFirst: boolean,
  reach: number,
  ownedW: number,
  edgePlace: number,
): { line: number; zone: Span; owned: Span } {
  const stage = c.state.stage;
  const dir = side === "left" ? 1 : -1;
  const atEdge = side === "left" ? x <= stage.x + EPS : x >= stage.x + stage.width - EPS;
  if (!isOuter || hasDrawnOutside(c.now, side, x) || !(atEdge || railFirst)) {
    const r = Math.max(reach, ownedW / 2);
    return { line: x, zone: [x - r, x + r], owned: [x - ownedW / 2, x + ownedW / 2] };
  }
  const windowEdge = side === "left" ? stage.x : stage.x + stage.width;
  const boundary = clamp(x, stage.x, stage.x + stage.width);
  const band0 = railFirst ? railOuter(c, side) + dir * RAIL_EDGE : boundary;
  const line = band0 + (dir * edgePlace) / 2;
  const span2 = (a: number, b: number): Span => [Math.min(a, b), Math.max(a, b)];
  return { line, zone: span2(railFirst ? band0 : windowEdge, line + dir * reach), owned: span2(band0, band0 + dir * edgePlace) };
}

/** Shared `EdgeSpec` builder for virtual side lines (`columnLine` and `sideBarLine`). */
function virtualLineSpec(args: {
  readonly c: Ctx;
  readonly side: "left" | "right";
  readonly kind: "columnLine" | "sideBarLine";
  readonly edgeKindId: "column" | "sideBar";
  readonly x: number;
  readonly at: number;
  /** Which line it is: its edge says so itself, nothing is matched or counted apart. */
  readonly beside: ColumnLine;
  readonly band: { readonly line: number; readonly zone: Span; readonly owned: Span };
  readonly place: Extract<Slot["place"], { kind: "column" | "sideBar" }>;
  readonly lands: (r: DropResult) => boolean;
  readonly tooThick: boolean;
  readonly span: Rect;
}): EdgeSpec {
  const { c, side, kind, edgeKindId, x, at, beside, band, place, lands, tooThick, span } = args;
  const stage = c.state.stage;
  return {
    id: virtualEdgeId(edgeKindId, side),
    edge: null,
    kind,
    lay: { phase: EDGE_KINDS[kind].phase, side, at },
    beside,
    vertical: false,
    zones: [{ zone: "start" as const, a: Math.max(band.zone[0], stage.x), b: Math.min(band.zone[1], stage.x + stage.width) }],
    slots: [slotAt(c, "start", band.line, targetId(place), place, lands)],
    refuse: () => (tooThick ? ("too-thick" as const) : ("no-room" as const)),
    own: null,
    holds: false,
    reserved: [],
    cards: [],
    across: (): Span => [span.y, span.y + span.height],
    owned: [span.y, span.y + span.height] as Span,
    ownedAlong: band.owned,
    drawn: false,
    marker: () => rect(clamp(x, stage.x, stage.x + stage.width), span.y, 0, span.height),
  };
}

/**
 * If `dragged` is the sole item of a dynamic `sideBar: true` edge pruned by `liftItem`, returns its boundary metadata
 * (ring in `rest`, stable `sideBar:<side>:...` lane id, side, and seen rect); otherwise null.
 */
export function vanishedSideBarLine(
  state: DockState,
  rest: DockState,
  seen: DockLayout,
  dragged: string,
): { readonly side: "left" | "right"; readonly ring: number; readonly line: ColumnLine; readonly edge: DockEdge; readonly rect: Rect } | null {
  const ownEdge = state.edges.find((e) => e.items.includes(dragged));
  if (!ownEdge || ownEdge.sideBar !== true || (ownEdge.side !== "left" && ownEdge.side !== "right")) return null;
  if (rest.edges.some((e) => e.id === ownEdge.id) || !state.sideBars?.[ownEdge.side]) return null;
  const el = seen.edges[ownEdge.id];
  if (!el || el.cross <= EPS) return null;
  const side = ownEdge.side;
  const shown = viewOf(state).view;
  const restShown = rest.edges.filter((e) => e.hidden !== true);
  const seenRings = sideRings(shown.edges, side);
  const ownRing = seenRings.get(ownEdge.id) ?? ownEdge.ring;
  const ring = restShown.filter((e) => e.side === side && (seenRings.get(e.id) ?? e.ring) < ownRing).length;
  const cols = openColsOn(shown, seen, side, (e) => isSideColumn(shown, e));
  let line: ColumnLine;
  if (cols.length === 0) line = { side, column: null, of: null };
  else if (ownRing < cols[0]!.ring) line = { side, column: cols[0]!.edge.id, of: "outer" };
  else {
    const seam = cols.find((col, i) => i > 0 && cols[i - 1]!.ring < ownRing && ownRing < col.ring);
    line = seam ? { side, column: seam.edge.id, of: "outer" } : { side, column: cols[cols.length - 1]!.edge.id, of: "inner" };
  }
  return { side, ring, line, edge: ownEdge, rect: el.rect };
}

/**
 * The side's column lines as an edge (virtual, along x): a slot on each line for a new column there, tiled as every
 * edge is (its kind's `reach` each way at most), down the columns' stretch. The lines lie where the user sees the
 * columns; each counts its ring with the item lifted.
 */
export function columnLines(c: Ctx, side: "left" | "right", railLands: boolean): EdgeSpec[] {
  const { state, now, dragged } = c;
  // The cap (`DockState.sideColumns`): a side that would hold its cap of columns with the item dropped on another side
  // (`rest`, the item lifted) offers no new one. A folded column counts; a declared column edge (not a dynamic one, which
  // an empty column loses) counts whether it holds items or not: empty, or emptied by the lift, it keeps its box and a
  // drop there lands in it, so its place is that column's, not a new column's on the same line.
  if (!columnRoom(c.rest, side)) return [];
  const cols = openColsOn(state, now, side, (e) => e.column === true);
  const own = Object.values(now.edges).filter((e) => e.side === side && e.rect.height > 0);
  const span = own[0]?.rect ?? now.content;
  // Rings as the side's edges lie (no ties): a static edge outer to the columns keeps its place.
  const rings = ringsOf(c, side);
  // Each line with the place a new column there would take in `solve`'s laying order: just before the column it lies
  // outside of (which it would push), just after the innermost (or every edge of the side, with no column).
  // Each line names itself (`ColumnLine`): the seen column it lies beside and which side of it, or none.
  const lines: { x: number; ring: number; at: number; line: ColumnLine }[] = [];
  const outerX = (r: Rect): number => (side === "left" ? r.x : r.x + r.width);
  const innerX = (r: Rect): number => (side === "left" ? r.x + r.width : r.x);
  const atOf = (e: DockEdge): number => c.lay.get(e.id)?.at ?? 0;
  cols.forEach((x) => lines.push({ x: outerX(x.r), ring: rings.before(x.edge), at: atOf(x.edge) - 0.5, line: { side, column: x.edge.id, of: "outer" } }));
  if (cols.length > 0) {
    const last = cols[cols.length - 1]!.edge;
    lines.push({ x: innerX(cols[cols.length - 1]!.r), ring: rings.after(last), at: atOf(last) + 0.5, line: { side, column: last.id, of: "inner" } });
  } else lines.push({ x: side === "left" ? now.content.x : now.content.x + now.content.width, ring: rings.count, at: Math.max(-1, ...state.edges.filter((e) => e.side === side).map(atOf)) + 0.5, line: { side, column: null, of: null } });
  // A new column lands where it shows open.
  const lands = (r: DropResult): boolean => {
    const me = r.layout.items[dragged]!;
    const el = me.edge ? r.layout.edges[me.edge] : undefined;
    return !!el && !me.inMenu && !el.folded && !el.rides && r.state !== c.state;
  };
  const { reach, place, edgePlace } = EDGE_KINDS.columnLine;
  // The rail stop takes its place only when one of its slots lands (`railLands`): a virtual edge with no landing slot
  // owns nothing, so the line is laid from the window's edge then (a panel that would ride over an open column).
  const railFirst = railLands && !!c.state.rails?.[side]?.accepts.includes(c.kind) && !!now.railPlaces[side] && !railDrawn(now.rails[side]);
  // No form of the item fits across a column the side can make (as thick as its template's `cross.max` at most): a
  // refusal on a line is for thickness, as on a real edge.
  const most = state.columns?.[side]?.cross.max;
  const tooThick = most !== undefined && thickerThan(formsOf(state.items[dragged]!, "column"), most);
  // One spec per line: a new column's place, owning a band of `place` px about its line (ranked where that column would
  // be laid), its slot's tile reaching `reach` each way past it as overreach.
  return lines.map((l, i) => {
    const band = virtualLineBand(c, side, l.x, i === 0, railFirst, reach, place, edgePlace);
    return virtualLineSpec({ c, side, kind: "columnLine", edgeKindId: "column", x: l.x, at: l.at, beside: l.line, band, place: { kind: "column", side, ring: l.ring }, lands, tooThick, span });
  });
}

/**
 * A side's vertical side-bar boundaries as virtual specs (`EDGE_KINDS.sideBarLine`): outer to the outermost open
 * `isSideColumn`, at each seam between adjacent open columns, and inner to the innermost open column (or at the
 * content's edge when no panel column is open). Any boundary interval already occupied in `rest` by an accepting side
 * bar (`isSideBar || compact`) is suppressed so drops join the existing bar instead of duplicating it.
 */
export function sideBarLines(c: Ctx, side: "left" | "right", railLands: boolean): EdgeSpec[] {
  const { state, now, dragged, kind } = c;
  const template = state.sideBars?.[side];
  if (!template || !edgeTakes(template, kind)) return [];
  const seenRings = sideRings(state.edges, side);
  const cols = openColsOn(state, now, side, (e) => isSideColumn(state, e));
  const own = Object.values(now.edges).filter((e) => e.side === side && e.rect.height > 0);
  const span = cols[0]?.r ?? own[0]?.rect ?? now.content;
  const rings = ringsOf(c, side);
  const outerX = (r: Rect): number => (side === "left" ? r.x : r.x + r.width);
  const innerX = (r: Rect): number => (side === "left" ? r.x + r.width : r.x);
  const atOf = (e: DockEdge): number => c.lay.get(e.id)?.at ?? 0;
  type Candidate = { x: number; ring: number; at: number; loRing: number; hiRing: number; ownedW: number; line: ColumnLine };
  const { reach, place, edgePlace } = EDGE_KINDS.sideBarLine;
  const candidates: Candidate[] = [];
  if (cols.length === 0) {
    candidates.push({
      x: side === "left" ? now.content.x : now.content.x + now.content.width,
      ring: rings.count,
      at: Math.max(-1, ...state.edges.filter((e) => e.side === side).map(atOf)) + 0.5,
      loRing: -Infinity,
      hiRing: Infinity,
      ownedW: place,
      line: { side, column: null, of: null },
    });
  } else {
    candidates.push({
      x: outerX(cols[0]!.r),
      ring: rings.before(cols[0]!.edge),
      at: atOf(cols[0]!.edge) - 0.5,
      loRing: -Infinity,
      hiRing: cols[0]!.ring,
      ownedW: place,
      line: { side, column: cols[0]!.edge.id, of: "outer" },
    });
    for (let i = 1; i < cols.length; i++) {
      const prev = cols[i - 1]!;
      const curr = cols[i]!;
      const pIn = innerX(prev.r);
      const cOut = outerX(curr.r);
      candidates.push({
        x: (pIn + cOut) / 2,
        ring: rings.before(curr.edge),
        at: (atOf(prev.edge) + atOf(curr.edge)) / 2,
        loRing: prev.ring,
        hiRing: curr.ring,
        ownedW: Math.max(place, Math.abs(cOut - pIn)),
        line: { side, column: curr.edge.id, of: "outer" },
      });
    }
    const last = cols[cols.length - 1]!;
    candidates.push({
      x: innerX(last.r),
      ring: rings.after(last.edge),
      at: atOf(last.edge) + 0.5,
      loRing: last.ring,
      hiRing: Infinity,
      ownedW: place,
      line: { side, column: last.edge.id, of: "inner" },
    });
  }
  // Suppress any boundary interval already occupied in `rest` by an accepting side bar (static or dynamic).
  const restIds = new Set(c.rest.edges.map((x) => x.id));
  const survivingBars = state.edges.filter((e) => e.side === side && restIds.has(e.id) && (isSideBar(state, e) || e.compact === true) && edgeTakes(e, kind));
  const lines = candidates.filter((cand) => !survivingBars.some((e) => {
    const r = seenRings.get(e.id)!;
    return cand.loRing < r && r < cand.hiRing;
  }));
  const lands = (r: DropResult): boolean => {
    const me = r.layout.items[dragged];
    const el = me?.edge ? r.layout.edges[me.edge] : undefined;
    return !!me && !me.inMenu && !!el && !el.shrunk && el.cross > EPS && r.state !== c.state;
  };
  const dir = side === "left" ? 1 : -1;
  const shownRail = railDrawn(now.rails[side]) ? now.rails[side] : null;
  const railInner = shownRail ? (side === "left" ? shownRail.rect.x + shownRail.rect.width : shownRail.rect.x) : null;
  const railFirst = railLands && !!c.state.rails?.[side]?.accepts.includes(kind) && !!now.railPlaces[side] && !shownRail;
  const tooThick = thickerThan(formsOf(state.items[dragged]!, "column"), template.cross.max);
  return lines.map((l) => {
    // When an outer boundary sits flush against a drawn rail, lay its owned band inward from the rail's inner edge so
    // it never overlaps the drawn rail and keeps its full owned width even at gutter = 0.
    const flushToRail = l.loRing === -Infinity && railInner !== null && (side === "left" ? l.x - l.ownedW / 2 < railInner - EPS : l.x + l.ownedW / 2 > railInner + EPS);
    const span2 = (a: number, b: number): Span => [Math.min(a, b), Math.max(a, b)];
    const band = flushToRail
      ? { line: railInner + (dir * l.ownedW) / 2, zone: span2(railInner, railInner + dir * Math.max(reach, l.ownedW)), owned: span2(railInner, railInner + dir * l.ownedW) }
      : virtualLineBand(c, side, l.x, l.loRing === -Infinity, railFirst, reach, l.ownedW, edgePlace);
    return virtualLineSpec({ c, side, kind: "sideBarLine", edgeKindId: "sideBar", x: l.x, at: l.at, beside: l.line, band, place: { kind: "sideBar", side, ring: l.ring }, lands, tooThick, span });
  });
}
