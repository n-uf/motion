/** The placed tiles as targets and refusals: a slot's pieces one target, home's joined, a drop's room noted. */
import { EPS, area, overlaps, rect, type Rect } from "@n-uf/placement";
import { targetId } from "../ids";
import { EDGE_ROOM_HOLD, type DockLayout, type Zone } from "../model";
import { landedLayout } from "./edges";
import type { EdgeKind } from "./kinds";
import { meet } from "./meet";
import type { ColumnLine, Ctx, DockDrop, DockRefusal, DropResult, EdgeSpec, Tile } from "./model";

/** The placed tiles as targets and refusals; a zone's refusals numbered by where they lie along the edge. */
export function emit(c: Ctx, placed: readonly Tile[]): { targets: DockDrop[]; refused: DockRefusal[]; ownHome: Rect | null; lines: ReadonlyMap<string, ColumnLine> } {
  const { state, now, base, dragged } = c;
  const homeId = targetId({ kind: "home", item: dragged });
  const targets: DockDrop[] = [];
  const refused: DockRefusal[] = [];
  const lines = new Map<string, ColumnLine>();
  const homeAfter = (): DropResult => ({ state, layout: landedLayout(state, now, dragged, c.prev) });
  // A zone's refusals are numbered by where they lie along the edge (then across it), not by clipping order, so a
  // refusal keeps its id from one frame to the next. A side's column lines are one edge (one spec per line).
  const pos = (t: Tile): [number, number] => (t.vertical ? [t.hit.y, t.hit.x] : [t.hit.x, t.hit.y]);
  const rank = new Map<Tile, number>();
  const edgeOf = (t: Tile): EdgeSpec | string => (t.spec?.edge ? t.spec : t.edge);
  const byZone = new Map<EdgeSpec | string, Map<Zone, Tile[]>>();
  for (const t of placed) {
    if (t.kind !== "refuse") continue;
    const zones = byZone.get(edgeOf(t)) ?? new Map<Zone, Tile[]>();
    byZone.set(edgeOf(t), zones.set(t.zone, [...(zones.get(t.zone) ?? []), t]));
  }
  for (const zones of byZone.values()) for (const group of zones.values()) group.sort((a, b) => pos(a)[0] - pos(b)[0] || pos(a)[1] - pos(b)[1]).forEach((t, n) => rank.set(t, n));
  let ownHome: Rect | null = null;
  let ownSlot: Rect | null = null;
  // Home's slot's tiles where no tile lies over its own place (the landing cuts of a bar handed it to other places).
  const homeTiles: Rect[] = [];
  for (const t of placed) {
    if (t.kind === "refuse") {
      const n = rank.get(t)!;
      refused.push({ id: targetId({ kind: "refuse", edge: t.edge, zone: t.zone, n }), edge: t.edge, zone: t.zone, hit: t.hit, ...(t.hits ? { hits: t.hits } : {}), reason: t.reason! });
      continue;
    }
    // Home's own tile when no slot names it: `home:<id>` covers it (below). Named by the home slot, it still bounds
    // `home:<id>` along the edge where an aim cut hands part of the own interval to a neighbor slot.
    if (t.kind === "home" && t.order === 0 && t.id !== homeId) ownSlot = t.hit;
    else if (t.kind === "home" && t.id !== homeId) homeTiles.push(t.hit);
    if (t.kind === "home" && t.id === homeId) {
      if (t.order === 0) ownHome = t.hit;
      continue;
    }
    // A slot whose tile came in more than one piece (a virtual edge's stretch cut off from its line; the two column
    // lines about the item's own column, one place) is one target: its pieces in `hits`, `hit` the largest.
    const first = targets.findIndex((x) => x.id === t.id);
    if (first >= 0) {
      const was = targets[first]!;
      const pieces = [...(was.hits ?? [was.hit]), ...(t.hits ?? [t.hit])];
      targets[first] = { ...was, hit: pieces.reduce((m, p) => (area(p) > area(m) ? p : m)), hits: pieces };
      continue;
    }
    if (t.kind === "home") {
      targets.push({ id: t.id, priority: t.priority, hit: t.hit, ...(t.hits ? { hits: t.hits } : {}), item: dragged, place: { kind: "home" }, after: homeAfter });
      continue;
    }
    if (t.spec?.beside) lines.set(t.id, t.spec.beside);
    const result = t.result!;
    // Its slot lies over an item its drop moves: until the room opens the indicator would cover it, so they open together.
    const atEdge = WINDOW_EDGE_KINDS.has(t.edgeKind) && touchesSide(state.stage, t.hits ?? [t.hit]);
    // One that changes an edge's thickness (a side's width, a bar's height) holds in its hit and landing rect (`roomHit`)
    // once its room is open: that is drawn there.
    const thickens = thicknessChanges(now, result.layout);
    const room = t.slot && slotOverMoved(now, base, result.layout, t.slot, dragged, t.edge) ? { opensRoom: true as const, ...(atEdge ? { roomHold: EDGE_ROOM_HOLD } : {}), ...(thickens ? { roomHit: hull(t.hit, t.slot) } : {}) } : {};
    targets.push({ id: t.id, priority: t.priority, hit: t.hit, ...(t.hits ? { hits: t.hits } : {}), ...(t.slot ? { slot: t.slot } : {}), ...(t.marker ? { marker: t.marker } : {}), ...room, item: dragged, place: t.place!, after: () => result });
  }
  // (Its own rect within the slot's tile: the own rect as it is wherever no aim cut lies inside it.)
  if (!ownHome && ownSlot) {
    // (Where the own rect as drawn lies outside it, a grower drawn over its slack: the tile itself.)
    const o = now.items[dragged]?.rect;
    ownHome = (o ? meet(o, ownSlot) : null) ?? ownSlot;
  } else if (!ownHome && homeTiles.length > 0) {
    // (Its own rect within them where it meets one, else the largest of them: never over another place's stretch.)
    const o = now.items[dragged]?.rect;
    const largest = (rs: readonly Rect[]): Rect => rs.reduce((m, r) => (area(r) > area(m) ? r : m));
    const met = o ? homeTiles.flatMap((h) => meet(o, h) ?? []) : [];
    ownHome = largest(met.length > 0 ? met : homeTiles);
  }
  return { targets, refused, ownHome, lines };
}

/** The smallest rect holding both: a hit and its landing rect, with no gap between them where they don't overlap. */
export function hull(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return rect(x, y, Math.max(a.x + a.width, b.x + b.width) - x, Math.max(a.y + a.height, b.y + b.height) - y);
}

/**
 * Whether a drop changes an edge's thickness around the content (a side's width, a bar's height): any edge of the
 * content moves.
 */
const thicknessChanges = (now: DockLayout, after: DockLayout): boolean => {
  const a = now.content;
  const b = after.content;
  return Math.abs(b.x - a.x) > EPS || Math.abs(b.y - a.y) > EPS || Math.abs(b.x + b.width - (a.x + a.width)) > EPS || Math.abs(b.y + b.height - (a.y + a.height)) > EPS;
};

/** The edge kinds that run along a side (rails, new-column lines): against the window's edge, their room waits less (`roomHold`). */
const WINDOW_EDGE_KINDS: ReadonlySet<EdgeKind> = new Set<EdgeKind>(["rail", "railStop", "sideBar", "columnLine", "sideBarLine"]);

/** Whether any of `pieces` reaches the stage's left or right edge. */
const touchesSide = (stage: Rect, pieces: readonly Rect[]): boolean => pieces.some((r) => r.x <= stage.x + EPS || r.x + r.width >= stage.x + stage.width - EPS);

/**
 * Whether `slot` lies over a docked item that a drop on edge `onto` moves: not `dragged`, nor an item of `onto` (they make
 * its gap). An item of the edge `dragged` leaves is measured from `lifted`, the layout with it gone: closing up over its
 * place is no move, being pushed by the drop is. The overlap is tested first: the layouts are at hand, and most items
 * lie clear of the slot.
 */
function slotOverMoved(now: DockLayout, lifted: DockLayout, after: DockLayout, slot: Rect, dragged: string, onto: string): boolean {
  const from = now.items[dragged]?.edge;
  return Object.entries(now.items).some(([id, was]) => {
    if (!overlaps(slot, was.rect) || id === dragged || was.floating || was.edge === onto) return false;
    const r = after.items[id]?.rect;
    const start = (from !== undefined && was.edge === from ? lifted.items[id]?.rect : undefined) ?? was.rect;
    return !!r && (Math.abs(r.x - start.x) > EPS || Math.abs(r.y - start.y) > EPS || Math.abs(r.width - start.width) > EPS || Math.abs(r.height - start.height) > EPS);
  });
}
