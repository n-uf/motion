/** What the virtual edges of a side share: its rings as a place counts them, its rail's outer side, and whether a drop collapses the item there. */
import { EPS } from "@n-uf/placement";
import { sideRings } from "../changes";
import { isHandFolded } from "../helpers";
import type { DockEdge } from "../model";
import type { Ctx, DropResult } from "./model";

/**
 * A side's rings as a place counts them, with the item lifted, for lines that lie in the seen geometry: `before(e)`,
 * just outside the seen edge `e`; `after(e)`, just inside it. The item's own column, which the lift deletes, counts
 * no ring: both lines about it are one place (home's).
 */
export function ringsOf(c: Ctx, side: "left" | "right"): { before: (e: DockEdge) => number; after: (e: DockEdge) => number; count: number } {
  const seen = sideRings(c.state.edges, side);
  const kept = c.rest.edges.filter((e) => e.side === side).map((e) => seen.get(e.id) ?? e.ring);
  const at = (e: DockEdge): number => seen.get(e.id) ?? e.ring;
  return { before: (e) => kept.filter((r) => r < at(e)).length, after: (e) => kept.filter((r) => r <= at(e)).length, count: kept.length };
}

/**
 * Where the side's undrawn rail stop starts, across: the window's edge (an inset's strip included), or, with drawn edges
 * of the side lying outside the rail's place (its outside bars), the rail place's outer side, flush after them.
 */
export function railOuter(c: Ctx, side: "left" | "right"): number {
  const { now, state } = c;
  const place = now.railPlaces[side];
  const windowEdge = side === "left" ? state.stage.x : state.stage.x + state.stage.width;
  if (!place) return windowEdge;
  const placeOuter = side === "left" ? place.x : place.x + place.width;
  const barOutside = Object.values(now.edges).some((e) => e.side === side && e.rect.width > 0 && e.rect.height > 0 && (side === "left" ? e.rect.x + e.rect.width <= placeOuter + EPS : e.rect.x >= placeOuter - EPS));
  return barOutside ? placeOuter : windowEdge;
}

/**
 * The one rule for "collapse it at this side": whether a drop's result has the item folded by hand and drawn at `side`,
 * wherever the state's `handFold` shows a collapsed panel there (a tile in a rail, a rider bar over the side's first
 * open column, a header in its column); not home, and the window fits. The rail strip and an occupied rail's stops
 * both land by it.
 */
export function collapsesAt(c: Ctx, result: DropResult, side: "left" | "right"): boolean {
  const me = result.layout.items[c.dragged];
  if (!me || me.floating || me.inMenu || !isHandFolded(result.state, c.dragged) || c.isHome(result) || !c.sound(result.layout)) return false;
  const sideOf = (edgeId: string | undefined): string | undefined => (edgeId ? result.layout.edges[edgeId]?.side : undefined);
  return me.rail === side || sideOf(me.rides) === side || sideOf(me.edge) === side;
}
