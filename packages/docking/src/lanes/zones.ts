/** Where a lane is drawn and where it is hit: its rect over a layout, a virtual lane's zone, and what one lane leaves another. */
import { EPS, area, rect, subtract, type Axis, type Rect } from "@n-uf/placement";
import { len, lo } from "../aim";
import { railDrawn } from "../helpers";
import type { DockLayout, DockRailLayout, DockState } from "../model";
import type { ColumnLine } from "../targets";
import { along, hull, type Marking, type Raw } from "./base";
import type { DockLane } from "./types";

/**
 * An empty edge's band less the drawn edges across it: along `axis` it stops at each one's side (the ones before its
 * middle cut its start, the others its end). Only a drawn edge that stands across the band's middle line cuts: one that
 * reaches a few pixels into the band (a rail starting below a drawn inner bar the empty band lies over) takes none of
 * the band's length, so its corner stays the band's.
 */
function clipAtDrawn(band: Rect, axis: Axis, cuts: readonly Rect[]): Rect {
  let a = lo(band, axis);
  let b = a + len(band, axis);
  const center = (a + b) / 2;
  const x = axis === "x" ? "y" : "x";
  const line = lo(band, x) + len(band, x) / 2;
  for (const c of cuts) {
    if (!(lo(c, x) < line - EPS && line < lo(c, x) + len(c, x) - EPS)) continue;
    const c0 = lo(c, axis);
    const c1 = c0 + len(c, axis);
    if ((c0 + c1) / 2 <= center) a = Math.max(a, c1);
    else b = Math.min(b, c0);
  }
  return b - a > EPS ? along(band, axis, a, b) : band;
}

/**
 * A column's lane less the zones of the new-column lines `targets()` offers inside it (`zones`: their lanes' hit rects):
 * one lane is hit there, the line's. What is left is the lane's `hits`, every piece of it (a zone shorter than the column
 * leaves the column hit above and below it as well as beside it). Only where it is hit: its `rect`, the marks and the
 * stretches along the column stay as drawn.
 */
export function lessZones(lane: DockLane, zones: readonly Rect[]): DockLane {
  const over = zones.filter((z) => z.x < lane.rect.x + lane.rect.width - EPS && lane.rect.x < z.x + z.width - EPS && z.y < lane.rect.y + lane.rect.height - EPS && lane.rect.y < z.y + z.height - EPS);
  if (over.length === 0) return lane;
  const pieces = over.reduce<Rect[]>((ps, z) => ps.flatMap((p) => subtract(p, z)), [lane.rect]).filter((p) => p.width > EPS && p.height > EPS);
  return pieces.length === 0 ? lane : { ...lane, hits: pieces };
}

/**
 * A side's one line (`column:<side>:$`, no column seen beside it) less the bands of the side's columns that draw
 * nothing and take the held item (their lanes' rects; a column that refuses it has no lane here): where a side shows
 * no column but holds one that draws nothing, a drop on its band goes into that column: a release there, more than
 * 12 px inside the band's inner side (the reach of a held lane, `exit`, at the default margins), opens no new column
 * when the pointer came from beyond that inner side, rested 320 ms, moved there at 2, 8 or 120 px a frame and rested
 * 480 ms. Laid over the band as well, the line would take a rest there wherever it is the deeper lane (it reaches
 * the window's edge where an inset band stops short of it), so a fast approach, which earns no path into either
 * lane, would open a new column where a slow one joins. The column's lane keeps its rect whole; only where the line
 * is hit changes, never where it is drawn or its marks. Where nothing of the line is left (the band covers its whole
 * box), it is kept as it is: the two lanes are one rect there, and the column's lane, the first, takes the tie.
 */
export function lessClosedBands(lanes: readonly DockLane[], byLane: ReadonlyMap<string, readonly Raw[]>, state: DockState, seen: DockLayout): DockLane[] {
  return lanes.map((l) => {
    const first = byLane.get(l.id)?.[0];
    const place = first?.target.place;
    if (place?.kind !== "column" || first?.line?.column !== null) return l;
    const side = place.side;
    const bands = lanes.filter((c) => state.edges.some((e) => e.id === c.id && e.side === side && e.column === true && (seen.edges[e.id]?.cross ?? 0) <= EPS)).map((c) => c.rect);
    const pieces = bands.reduce<Rect[]>((ps, b) => ps.flatMap((p) => subtract(p, b)), [...l.hits]).filter((p) => p.width > EPS && p.height > EPS);
    return bands.length === 0 || pieces.length === 0 ? l : { ...l, hits: pieces };
  });
}

/**
 * A new column's lane: one per line `targets()` offers, keyed by the line its target lies on (`Raw.line`), never by a
 * ring counted apart: `column:<side>:<column>` for the line on a seen column's outer side (toward the window's edge),
 * `column:<side>:<column>:inner` for the line on the innermost column's inner side, `column:<side>:$` for a side's one
 * line where it has no seen column. No key is shared: every line has its own. (A column target with no line would be
 * keyed by its own id, `id`, its own too; none reaches here.)
 */
export function columnLaneId(line: ColumnLine | undefined, id: string): string {
  if (!line) return id;
  return line.column === null ? `column:${line.side}:$` : `column:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`;
}

/** Ring-independent lane id for a virtual vertical side-bar boundary (`sideBar:<side>:<col>`, `:inner`, or `:$`). */
export function sideBarLaneId(line: ColumnLine | undefined, fallback: string): string {
  if (!line) return fallback;
  return line.column === null ? `sideBar:${line.side}:$` : `sideBar:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`;
}

export function newColumnHit(list: readonly Raw[], seen: DockLayout, drawn: Rect): Rect[] | undefined {
  const first = list[0];
  if (first?.sideBar) {
    if (first.sideBar.homeEdge !== undefined || first.sideBar.column === null) return lessRail([first.sideBar.rect], seen.rails[first.sideBar.side], drawn);
    return sideBarZone(list, seen, drawn);
  }
  const place = first?.target.place;
  if (place?.kind !== "column") return undefined;
  if (first?.line?.column !== null) return lineZone(list, seen, drawn);
  return lessRail([drawn], seen.rails[place.side], drawn);
}

/** A virtual side-bar boundary's hit zone over the layout as seen, less the side's drawn rail. */
export function sideBarZone(list: readonly Raw[], seen: DockLayout, drawn: Rect): Rect[] {
  const first = list[0]!;
  const hits = (first.target.hits ?? [first.hit]).map((h) => meet(h, drawn));
  return lessRail(hits, seen.rails[first.sideBar!.side], drawn);
}

/**
 * A new column line's zone, where `targets()` offers it: its targets' hits over the layout as seen (every piece), within
 * where the lane is drawn (`drawn`, its `rect`: where none lies there, all of it), less the side's drawn rail. A line
 * beside a seen column is hit there only (`newColumnHit`) and owns it: a column's lane is not hit inside it
 * (`lessZones`).
 */
export function lineZone(list: readonly Raw[], seen: DockLayout, drawn: Rect): Rect[] {
  const place = list[0]!.target.place as { side: "left" | "right" };
  const hits = list.flatMap((r) => r.target.hits ?? [r.hit]).map((h) => meet(h, drawn));
  return lessRail(hits, seen.rails[place.side], drawn);
}

/** `rects` less the side's `rail` where it is drawn, every piece; where nothing is left, all of `drawn`. */
function lessRail(rects: readonly Rect[], rail: DockRailLayout | null | undefined, drawn: Rect): Rect[] {
  const pieces = (railDrawn(rail) ? rects.flatMap((h) => subtract(h, rail.rect)) : rects).filter((p) => p.width > EPS && p.height > EPS);
  return pieces.length === 0 ? [drawn] : pieces;
}

/**
 * Where a new column's or virtual side bar's lane is drawn: its rect as seen less the side's drawn rail (the largest
 * piece, as a target's `hit` is), never over the rail, though the column's box lands where a lifted tile's rail was.
 * Any other lane: `r`.
 */
export function clearOfRail(r: Rect, list: readonly Raw[], seen: DockLayout): Rect {
  const first = list[0];
  const place = first?.target.place;
  const side = first?.sideBar ? first.sideBar.side : place?.kind === "column" ? place.side : undefined;
  const rail = side ? seen.rails[side] : undefined;
  if (!railDrawn(rail)) return r;
  const pieces = subtract(r, rail.rect);
  return pieces.length === 0 ? r : pieces.reduce((m, p) => (area(p) > area(m) ? p : m));
}

/** Where `a` and `b` meet (empty: a width or height of 0). */
function meet(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

/**
 * A lane's rect over the layout `over`: the edge as drawn there, else (an empty edge, a virtual lane) the band its drops
 * are drawn at. At a corner an empty edge's lane gives way to a drawn edge across it, as its marks do (`settle`): the
 * band is clipped along its axis to stop at that edge's side, so a pointer on the drawn edge is in that edge's lane.
 * Between two edges not drawn the corner is as it was. `band`: the band whole, for an empty edge.
 *
 * One layout (decision 0002): whether and where the lane gives way is read in `over` itself. Over the layout as seen it
 * is the lane's hit rect; over a state's layout, the rect its marks are clipped to there.
 */
export function laneRectOver(list: readonly Raw[], over: DockLayout, marking: Marking): { rect: Rect; band?: Rect } {
  const first = list[0]!;
  if (first.sideBar) {
    const hitHull = (first.target.hits ?? [first.hit]).reduce(hull, first.sideBar.rect);
    return { rect: hitHull, band: first.sideBar.rect };
  }
  const axis = first.axis;
  const edgeLayout = first.edge ? over.edges[first.edge] : undefined;
  const band = list.map((r) => r.landing).reduce(hull);
  if (!edgeLayout) return { rect: list.every((r) => r.strip) ? list.map((r) => r.hit).reduce(hull) : list.map((r) => r.hit).reduce(hull, band) };
  const drawnAt = drawnRect(over, first.edge!);
  if (drawnAt) return { rect: drawnAt };
  const whole = axis === "x" ? rect(edgeLayout.rect.x, band.y, edgeLayout.rect.width, band.height) : rect(band.x, edgeLayout.rect.y, band.width, edgeLayout.rect.height);
  return { rect: clipAtDrawn(whole, axis, marking.crossing(first.edge!, over)), band: whole };
}

/** Whether `layout` draws the edge `id`: open (wider than nothing across), or a column folded into its side's rail. Internal. */
export function drawnIn(layout: DockLayout, id: string): boolean {
  return drawnRect(layout, id) !== undefined;
}

/**
 * Where `layout` draws the edge `id`: its rect when open; when folded into its side's rail, the run of its tiles there (the
 * hull of its segments, as `targets()` cuts it: the rest of the rail is other columns' tiles, or nothing); else undefined.
 */
export function drawnRect(layout: DockLayout, id: string): Rect | undefined {
  const e = layout.edges[id];
  if (!e) return undefined;
  if (e.cross > EPS) return e.rect;
  if (!e.folded) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- guard for a rail entry left undefined in a layout built by JavaScript callers
  const run = Object.values(layout.rails).flatMap((r) => r?.segments.filter((g) => g.edge === id).map((g) => g.rect) ?? []);
  return run.length > 0 ? run.reduce(hull) : undefined;
}

