/** Sliding spots: one per free stretch of a bar or a toolbar rail, landing where the hand holds the item. */
import { EPS, clamp, type Point } from "@n-uf/placement";
import { SNAP_DISTANCE, len, lo, zoneIn } from "../aim";
import type { DockPlace } from "../changes";
import { aimOnce, sizeOf, type DockGrab, type Grab } from "../grab";
import type { DockItemLayout, DockLayout, DockState, Zone } from "../model";
import { landsAt, neighbors, slideRange } from "../slide";
import { landedLayout, type DockDrop, type DropResult } from "../targets";
import { ORIGIN, STEP, hull, type Raw } from "./base";
import { stretches } from "./stretches";
import type { DockLaneOptions } from "./types";

/** Nearest snap point to `x0` within `snapDistance`, else `x0`. */
function nearestSnap(x0: number, snaps: readonly number[], snapDistance: number): number {
  let best = x0;
  let d = Infinity;
  for (const q of snaps) if (Math.abs(q - x0) <= snapDistance && Math.abs(q - x0) < d) [best, d] = [q, Math.abs(q - x0)];
  return best;
}

/** Clamped and snapped sliding start along `[from, to]` (`LaneSlide.step`). */
export function slideStartAt(raw: number, from: number, to: number, snaps: readonly number[], snapDistance: number): number {
  const c = clamp(raw, from, to);
  const s = nearestSnap(c, snaps, snapDistance);
  return snaps.includes(s) ? s : clamp(Math.round(c / STEP) * STEP, from, to);
}

/** Memoizes `(result, grab)` per quantized sliding start and grab point. */
export function makeGrabMemo(): (r: DropResult, g: Point, pos: number) => DropResult {
  const aimed = new Map<string, DropResult>();
  return (r, g, pos) => {
    const k = `${Math.round(pos * 1000) / 1000} ${g.x} ${g.y}`;
    let out = aimed.get(k);
    if (!out || out.state !== r.state) aimed.set(k, (out = { ...r, grab: g }));
    return out;
  };
}

/**
 * One sliding spot per free stretch of a bar or a toolbar rail (`stretchPositions: "free"`): the same stretches as
 * `pitchedSpots` (between the items as the drop finds them with the held item lifted, in the forms the drop leaves them
 * in, a start zone after a start item or the edge's start, an end zone before an end item or the edge's end), as one
 * range of landings from flush against the neighbor
 * before it to flush against the one after it. A landing is a dock keeping the `space` that puts the item there: in the
 * start zone left of the edge's middle, the end zone right of it (the other where the stretch has only one). The range
 * holds the landings that land where they were aimed (within 1 px) with every fixed item kept, checked at its ends and
 * every `sample` px between. The docks that land inside it with its neighbors either side (the item's own place, a plain
 * dock, a center dock) are taken over: each is a snap point that commits that dock as it is, so a center dock's snap
 * moves its center neighbor by design (the center zone re-centers its items), where a plain dock leaves its neighbors
 * put. A stretch is the room the drop makes (`stretches`: a neighbor stepping down to a shorter form counts). One
 * shorter than the item has none, nor one bounded on both sides by zones the item cannot dock in (no
 * start-zone item or edge start before it, no end-zone item or edge end after it: no zone can take it); next to a center
 * item a stretch still has one wherever a zone can take the item, and its plain docks stay spots of their own where it
 * has none.
 */
export function slidingSpots(state: DockState, dragged: string, options: DockLaneOptions, seen: DockLayout, lifted: DockLayout, raws: readonly Raw[], sample: number, grabs: (grab: DockGrab | undefined) => Grab): { spots: Raw[]; absorbed: Set<Raw> } {
  const spots: Raw[] = [];
  const absorbed = new Set<Raw>();
  const snapDistance = Number.isFinite(options.snapDistance) && options.snapDistance! >= 0 ? options.snapDistance! : SNAP_DISTANCE;
  const own = landedLayout(state, seen, dragged, options.previous ? { previous: options.previous } : {}).items[dragged];
  const ownEdge = own && !own.floating && !own.inMenu ? own.edge : undefined;
  stretches(state, dragged, options, seen, lifted, raws, (run) => ({ w, zones, atOf, spaceAt, before, after, room }) => {
    const { e, axis, mine } = run;
    // (A stretch shorter than the item still offers its start, flush after the neighbor before it, where a dock there
    // lands: a point, below, as a pitched stretch's end gives it.)
    if (zones.length === 0) return;
    {
      // The range (`slideRange`): the landings that land where aimed, at its ends and every `sample` px between. The one
      // range the tiles cut a place over free room from.
      const range = slideRange(run, room, sample);
      if (!range) return;
      const { from, to, land } = range;
      const bId = before?.id ?? "^";
      const nId = after?.id ?? "$";
      // Room for the item at a single start (no room past it, or a range under a pixel, the grain a free start lands on:
      // `STEP`) is a point, no range: a plain dock there, as a pitched stretch's end gives, unless one lands there already
      // (the item's own place, say), which stays a spot of its own. Every landing a room offers has a spot.
      if (to - from < STEP) {
        if (mine.some((r) => !r.slide && Math.abs(lo(r.landing, axis) - from) <= 1)) return;
        // Its zone as a pitched stretch's end takes it: the start zone first (flush after the neighbor before it).
        const firstZone = ((): { place: DockPlace; result: DropResult } | null => {
          for (const zone of zones) {
            const space = spaceAt(zone, from);
            if (space < -EPS) continue;
            const place: DockPlace = { edge: e.id, zone, at: atOf(zone), space: Math.max(0, space) };
            const hit = landsAt(run, place, from);
            if (hit) return { place, result: { state: hit.next, layout: hit.layout } };
          }
          return null;
        })();
        const { place, result } = firstZone ?? range.start;
        const landed = result.layout.items[dragged]!.rect;
        const n = neighbors(result.layout, e.id, dragged, axis);
        const zone = place.zone as Zone;
        const isHome = ownEdge === e.id && !!own && Math.abs(lo(own.rect, axis) - lo(landed, axis)) <= 1 && Math.abs(len(own.rect, axis) - len(landed, axis)) <= 1;
        const target: DockDrop = { id: `pitch:${e.id}:${zone}:${place.at}:${Math.round(place.space ?? 0)}`, priority: 2, hit: landed, slot: landed, item: dragged, place: { kind: "gap", edge: e.id, zone, at: place.at }, after: () => result };
        // Its id: the plain dock's, or where a dock between the same neighbors has that one (landing elsewhere, the item
        // in another form), a pitched spot's (`@<pitches kept>`).
        const plain = `${e.id}/${zone}/${n.before}|${n.next}`;
        const id = mine.some((r) => r.id === plain) ? `${plain}@${Math.round((place.space ?? 0) / sample)}` : plain;
        spots.push({ lane: e.id, edge: e.id, axis, id, ...n, landing: landed, layout: result.layout, target, hit: landed, ...(isHome ? { home: true as const } : {}) });
        return;
      }
      // The docks landing inside it, its neighbors either side: snap points that commit as they are.
      const inside = mine.filter((r) => !r.slide && r.before === bId && r.next === nId && Math.abs(len(r.landing, axis) - w) <= 1 && lo(r.landing, axis) >= from - 1 && lo(r.landing, axis) <= to + 1);
      for (const r of inside) absorbed.add(r);
      const homeRaw = inside.find((r) => r.home);
      // Snap points are keyed by what they commit: a taken-over dock as it is (`raw`), else the plain dock at that start.
      // Two points are one only where they lie on the same start, the taken-over dock then winning (the item's own place
      // first), so a dock that lies near an end without lying on it keeps its own point and stays reachable.
      const points: { at: number; raw?: Raw }[] = [];
      const put = (at: number, raw?: Raw): void => {
        const same = points.find((p) => Math.abs(p.at - at) < 1e-6);
        if (!same) points.push({ at, ...(raw ? { raw } : {}) });
        else if (raw && !same.raw) same.raw = raw;
      };
      put(from);
      put(to);
      // Two docks at one start: the item's own place first, then the dock in the zone of the neighbor before the stretch
      // (a drop flush after the last start-zone item stays in the start zone), as the tiles break it (`../targets`).
      const beforeZone = zoneIn(run.base, before?.id);
      const rank = (r: Raw): number => (r.home ? 0 : r.target.place.kind === "gap" && r.target.place.zone === beforeZone ? 1 : 2);
      for (const r of [...inside].sort((p, q) => rank(p) - rank(q))) put(lo(r.landing, axis), r);
      // The item's own place wins near it: no other snap point within twice the snap distance of it, so every start
      // within the snap distance of home snaps home (a press, a wobble and a release is home).
      const homeAt = homeRaw ? lo(homeRaw.landing, axis) : undefined;
      const kept = points.filter((p) => homeAt === undefined || Math.abs(p.at - homeAt) < 1e-6 || Math.abs(p.at - homeAt) > 2 * snapDistance).sort((p, q) => p.at - q.at);
      const snaps = kept.map((p) => p.at);
      /** The taken-over dock that commits at `x0`, if `x0` is a snap point of one. */
      const dockAt = (x0: number): Raw | undefined => kept.find((p) => Math.abs(p.at - x0) < 1e-6)?.raw;
      const { at } = range;
      const startAt = (raw: number): number => slideStartAt(raw, from, to, snaps, snapDistance);
      const results = new Map<string, DropResult>();
      /** What a drop with the item's start at `x0` commits: a taken-over dock's own drop there, else the dock to `x0`. */
      const commitAt = (x0: number): DropResult => {
        const r = dockAt(x0);
        const k = `${r ? "dock " : ""}${Math.round(x0 * 1000) / 1000}`;
        const known = results.get(k);
        if (known) return known;
        const result = r ? r.target.after(ORIGIN) : (land(x0) ?? range.nearest(x0)).result;
        results.set(k, result);
        return result;
      };
      // The landing as listed: at the item's own place where it lies here, else the stretch's point nearest it, else
      // its start.
      const rest = homeRaw ? lo(homeRaw.landing, axis) : ownEdge === e.id && own ? nearestSnap(clamp(lo(own.rect, axis), from, to), snaps, snapDistance) : from;
      const restResult = commitAt(rest);
      // Its place is the dock at that landing: the item's own (its zone and index) where it rests at home, a taken-over
      // dock's own, else the plain dock there.
      const ownZone = own?.zone;
      const restPlace = ((): { zone?: Zone; at: number; space?: number } | undefined => {
        if (homeRaw) return ownZone && zones.includes(ownZone) ? { zone: ownZone, at: atOf(ownZone), space: Math.max(0, spaceAt(ownZone, rest)) } : land(rest)?.place;
        const p = dockAt(rest)?.target.place;
        return p && p.kind === "gap" ? p : land(rest)?.place;
      })();
      const landing = homeRaw ? homeRaw.landing : (restResult.layout.items[dragged]?.rect ?? at(rest));
      // The grab in the form the item takes in the stretch (its listed landing's form, at its own length there, `w`, by
      // its landing's cross); a landing that lies in another form is aimed once more (`aimOnce`), never again.
      const restLaid: DockItemLayout | undefined = restResult.layout.items[dragged];
      const cross = restLaid?.rect ?? landing;
      const inStretch = axis === "x" ? { width: w, height: cross.height } : { width: cross.width, height: w };
      const withGrabAt = makeGrabMemo();
      const target: DockDrop = {
        id: `slide:${e.id}:${bId}|${nId}`,
        priority: 2,
        hit: hull(at(from), at(to)),
        slot: landing,
        item: dragged,
        place: { kind: "gap", edge: e.id, zone: restPlace?.zone ?? zones[0]!, at: restPlace?.at ?? atOf(zones[0]!), ...(restPlace?.space ? { space: restPlace.space } : {}) },
        after: (point: Point, grab?: DockGrab) => {
          const p = axis === "x" ? point.x : point.y;
          // The start the pointer less the grab puts it at, and what that commits; re-aimed at most once (`aimOnce`).
          const aimAt = (g: Point): { x0: number; r: DropResult } => {
            const x0 = startAt(p - g[axis]);
            return { x0, r: commitAt(x0) };
          };
          const { result, grab: g } = aimOnce(grabs(grab), "lane", { laid: restLaid, size: inStretch }, aimAt, (a) => a.r.layout.items[dragged], (l) => sizeOf(l.rect));
          return withGrabAt(result.r, g, result.x0);
        },
      };
      const zone = zones[0]!;
      spots.push({
        lane: e.id,
        edge: e.id,
        axis,
        id: `${e.id}/${zone}/${bId}|${nId}@slide`,
        before: bId,
        next: nId,
        landing,
        layout: restResult.layout,
        target,
        hit: target.hit,
        ...(homeRaw ? { home: true as const } : {}),
        // Its stretch of the lane is cut from its range's end landings, where its drop lands at the hand: a range that runs
        // into a growing neighbor's slack (the room the drop makes; the neighbor gives way) cuts from there too.
        slide: { from, to, snaps, snapDistance, step: STEP, first: at(from), last: at(to) },
      });
    }
  });
  return { spots, absorbed };
}
