/** One lane from its raw spots: its spots in order with their stretches, its refused stretches and its marks. */
import { EPS, clamp, rect, type Rect } from "@n-uf/placement";
import { aimOrder, aimSlack, byLanding, len, lo, zoneIn, type AimPlace } from "../aim";
import type { DockLayout } from "../model";
import { givesWay, onEdge } from "../slide";
import type { DockRefusal } from "../targets";
import { sameRect, type Held, type Marking, type Raw } from "./base";
import { edgeMarks, virtualMarks } from "./marks";
import type { DockLane, DockSpot, LaneRefusal } from "./types";
import { clearOfRail, drawnRect, laneRectOver, newColumnHit } from "./zones";

/** Where `layout` draws every item other than `dragged`, as a key (rects to the px; an item in a menu as `m`). */
function othersKey(layout: DockLayout, dragged: string): string {
  return Object.keys(layout.items)
    .filter((id) => id !== dragged)
    .sort()
    .map((id) => {
      const it = layout.items[id]!;
      return it.inMenu ? `${id}:m` : `${id}:${Math.round(it.rect.x)},${Math.round(it.rect.y)},${Math.round(it.rect.width)},${Math.round(it.rect.height)}`;
    })
    .join(";");
}

/** A raw spot as the aim order reads it. */
interface Spot extends AimPlace {
  readonly r: Raw;
}

/**
 * One lane from its spots: its hit rect and its spots in order with their stretches (both as seen; a panel column cut
 * by halves of what `drawn` draws), its refused stretches, and its marks in `drawn`: the held item among its items where
 * `showsHeld` (a spot's layout that draws it here), else drawn nowhere; each neighbor's giving way judged in `drawn`.
 * `besideFloor`: the shortest room beside the held item that is a box (a sliding spot's: any).
 */
export function laneFrom(
  id: string,
  list: readonly Raw[],
  drawn: DockLayout,
  seen: DockLayout,
  dragged: string,
  rs: readonly DockRefusal[],
  halves: boolean,
  held: Held,
  marking: Marking,
  showsHeld = false,
  besideFloor?: number,
  heldSideBarEdge?: string,
): DockLane | null {
  if (list.length === 0) return null;
  const first = list[0]!;
  const axis = first.axis;
  // The lane's rect as seen, and the band an empty edge's marks are laid over (`settle` cuts them at the drawn edges). A
  // new column's lane is drawn clear of the side's drawn rail (`clearOfRail`, its `rect`) and hit on its line only
  // (`newColumnHit`, its `hits`, inside its `rect`); its stretches and marks are laid over the rect as seen
  // (`drawnLaneRect`).
  const { rect: drawnLaneRect, band: markBand } = laneRectOver(list, seen, marking);
  const laneRect = clearOfRail(drawnLaneRect, list, seen);
  const laneHits = newColumnHit(list, seen, laneRect) ?? [laneRect];
  // In order (`byLanding`); one landing is one spot (the item's own place where it is one of them); one id is one spot.
  // A sliding spot lies in order by its first landing (at its stretch's start), and cuts by its landing at either end.
  const sorted = list
    .map((r): Spot => ({ r, first: r.slide?.first ?? r.landing, last: r.slide?.last ?? r.landing, home: !!r.home, beside: r.target.place.kind === "gap" && r.target.place.zone === zoneIn(seen, r.before) }))
    .sort((a, b) => byLanding(axis, a, b));
  // On a bar or a toolbar rail the item's own place is one landing for half a pitch around it: another spot landing
  // that near (a center dock beside a place near the middle) is home's, so away and back to the press point is home.
  const homeAt = halves ? undefined : list.find((r) => r.home)?.landing;
  const nearHome = (r: Raw): boolean => !!homeAt && !r.home && !r.slide && Math.abs(lo(r.landing, axis) - lo(homeAt, axis)) < Math.max(0, marking.pitch) / 2;
  // Each against the spots kept so far (not one dropped as home's), the item's own place winning its landing: a dock
  // landing a fraction of a pixel before it (sorted first) never takes its place. Of two home targets there, the one
  // listed last stands (`home:<id>`, over the item's own rect).
  const places: Spot[] = [];
  for (const p of sorted) {
    const x = p.r;
    if (nearHome(x)) continue;
    const k = places.findIndex(({ r: y }) => (!x.slide && !y.slide && sameRect(y.landing, x.landing)) || y.id === x.id);
    if (k < 0) places.push(p);
    else if (x.home && !places.some((y) => y.r.id === x.id && y !== places[k])) places[k] = p;
  }
  const unique = places.map((p) => p.r);
  const start = lo(drawnLaneRect, axis);
  const end = start + len(drawnLaneRect, axis);
  // The cuts are made over the lane's band whole (an empty edge's before its clip at a drawn edge), then the stretches are
  // clipped to the lane: the clip hands the drawn edge only the stretch that lies on it. A spot whose stretch lies there
  // whole is that edge's (the pointer there is in its lane); the spot whose stretch the clip falls in starts at the clip,
  // so the clip leaves no spot with no stretch, and none a pointer off the drawn edge reached goes.
  const whole = markBand ?? drawnLaneRect;
  const bandStart = lo(whole, axis);
  const bandEnd = bandStart + len(whole, axis);
  // The cut between two spots. In a panel column (`halves`), between two spots sharing a neighbor, that item's middle in
  // `drawn` (the upper half above it, the lower half below); else halfway across the gap between their landings (each in
  // its own layout), so the pointer is at the landing it picks, or as near one as the other: a toolbar moved along a bar
  // or a rail stays at the hand however wide its neighbors (R12: a long neighbor between two landings puts a gap between
  // them, and halfway across it the pointer is at the landing it picks). Off a panel column, where two landings overlap
  // (spots a pitch apart over a free stretch, the pointer inside both) the cut is measured where the item is held:
  // halfway between the points the pointer holds in each (the grab in each landing's own form), and a pointer at its
  // press point lies on the item's own place. Kept inside the lane and in order.
  const drawnItems = first.edge && halves ? new Map(onEdge(drawn, first.edge, dragged, axis).map((o) => [o.id, o.r])) : new Map<string, Rect>();
  // On a bar or a toolbar rail a spot nearer no pointer (its stretch between the landing cuts is empty) is left out of the
  // cutting, so it moves no other spot's cut; it keeps a spot with no stretch, at that cut. The one row of places the
  // tiles cut by (`aimOrder`).
  const shared = (a: Spot, b: Spot): Rect | undefined => (a.r.next === b.r.before && a.r.next !== "$" ? drawnItems.get(a.r.next) : undefined);
  const cuts = aimOrder(places, { axis, band: [bandStart, bandEnd], slack: aimSlack(marking.pitch), ...(halves ? { shared } : {}) }, (p, end) => held(p.r, end === "last"));
  const spots: DockSpot[] = unique.flatMap((x, i) => {
    const a = i === 0 ? bandStart : cuts[i - 1]!;
    const b = i === unique.length - 1 ? bandEnd : cuts[i]!;
    const along = [clamp(a, start, end), clamp(b, start, end)] as const;
    // Left out only where the clip took its whole stretch (never the item's own place).
    return along[1] - along[0] > EPS || b - a <= EPS || x.home ? [{ x, along }] : [];
  }).map(({ x, along }) => ({
    id: x.id,
    along,
    landing: x.landing,
    // A sliding spot's target holds the pointer over its stretch only (its range of landings runs past the cuts either
    // side, over the neighbors' stretches).
    target:
      x.slide && along[1] - along[0] > EPS
        ? { ...x.target, hit: axis === "x" ? rect(along[0], x.target.hit.y, along[1] - along[0], x.target.hit.height) : rect(x.target.hit.x, along[0], x.target.hit.width, along[1] - along[0]) }
        : x.target,
    ...(x.home ? { home: true as const } : {}),
    ...(x.pitched ? { pitched: true as const } : {}),
    ...(x.slide ? { slide: { from: x.slide.from, to: x.slide.to, snaps: x.slide.snaps, snapDistance: x.slide.snapDistance, step: x.slide.step } } : {}),
    others: othersKey(x.layout, dragged),
  }));
  // The item's length along the lane: its shortest landing here. A refused stretch shorter than it joins its spots.
  const itemLen = Math.min(...unique.map((x) => len(x.landing, axis)));
  const refused: LaneRefusal[] = first.edge
    ? rs
        .filter((f) => f.edge === first.edge)
        .flatMap((f) => (f.hits ?? [f.hit]).map((h) => ({ along: [clamp(lo(h, axis), start, end), clamp(lo(h, axis) + len(h, axis), start, end)] as const, reason: f.reason })))
        .filter((f) => f.along[1] - f.along[0] >= itemLen - EPS)
    : [];
  // The places a drop here lands: its spots' neighbors (`<before>|<after>`), so a mark lies only where one lands.
  const pairs = new Set(unique.map((x) => `${x.before}|${x.next}`));
  // Marks lie in the layout as drawn, so on the edge as drawn there: a held spot's room can move the whole edge (a bar
  // it leaves empty lets a rail start higher), and its items with it.
  // An edge `drawn` doesn't draw lays its marks along its band in `drawn` too (one layout); the band as seen is the hit
  // rect's only. A column `drawn` folds into its side's rail (zero wide, its items the rail's segments) lays them along
  // that rail: the band it is drawn in there, not the open column's.
  const drawnEdge = first.edge ? drawn.edges[first.edge] : undefined;
  const markRect = (first.edge ? drawnRect(drawn, first.edge) : undefined) ?? laneRectOver(list, drawn, marking).band ?? markBand ?? drawnLaneRect;
  // The items as `drawn` draws them, a growing one (a title filling the bar) at its grown length: a mark lies over free room
  // only, never over an item. A drop beside a title may still take its growth (the places are read with it at its natural
  // length); the guide there is the line at its drawn end, and in the frame that lands the item the title is drawn given
  // way. Off the held lane the lifted item is drawn nowhere on it (it is at the pointer or in another lane): its own place
  // is free stretch like any other.
  const marked = first.edge ? onEdge(drawn, first.edge, showsHeld ? "" : dragged, axis) : [];
  // Where each place lands (`<before>|<after>`, not a pitched spot's): a short room is drawn as its spot lands. On bars
  // and toolbar rails only; a panel column keeps its lines.
  const landings = new Map<string, { landing: Rect; layout: DockLayout }>();
  // A sliding spot's layout is its stretch's: every landing in it leaves its neighbors in the same forms and places.
  if (!halves) for (const x of unique) if (!x.pitched && !x.home && !landings.has(`${x.before}|${x.next}`)) landings.set(`${x.before}|${x.next}`, { landing: x.landing, layout: x.layout });
  // (An edge `drawn` has no trace of, a dynamic column it deletes, marks nothing there: the layout that creates it does.)
  const sideBarCreated = first.sideBar && showsHeld && heldSideBarEdge ? drawn.edges[heldSideBarEdge] : undefined;
  const marks = first.edge && !drawnEdge
    ? []
    : first.edge
      ? edgeMarks(id, markRect, axis, marked, refused, itemLen, (pair) => pairs.has(pair) || pair.split("|").includes(dragged), dragged, {
          besideMin: besideFloor ?? (halves || marking.pitch <= 0 ? itemLen : marking.pitch),
          gap: marking.gap(first.edge),
          landingOf: (pair) => landings.get(pair),
          // Judged against the layout the marks are drawn in: one layout, the screen's.
          givesWay: (iid, side, after) => givesWay(drawn.items[iid], after.items[iid], id, side, (r) => [lo(r, axis), lo(r, axis) + len(r, axis)]),
        })
      : first.sideBar
        ? sideBarCreated
          ? edgeMarks(
              id,
              sideBarCreated.rect,
              "y",
              onEdge(drawn, heldSideBarEdge!, "", "y"),
              [],
              itemLen,
              (pair) => pair.split("|").includes(dragged),
              dragged,
              {
                besideMin: besideFloor ?? (marking.pitch <= 0 ? itemLen : marking.pitch),
                gap: first.sideBar.gap,
                landingOf: () => undefined,
                givesWay: () => null,
              },
            )
          : [{ id: `${id}/box/${id}/line`, kind: "box" as const, rect: first.sideBar.rect }]
        : virtualMarks(id, unique, drawn.items[dragged]);
  return { id, rect: laneRect, hits: laneHits, axis, spots, refused, marks, ...(list.every((r) => r.strip) ? { owns: true as const } : {}) };
}
