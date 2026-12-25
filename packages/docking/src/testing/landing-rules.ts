/** What a landing row checks: the hand rule and its bounds, the Near guides' rule, and what differs between a row and a play. */
import type { Point, Rect } from "@n-uf/placement";
import { dockDrag } from "../drag";
import type { DockLayout } from "../index";
import { lanes, type DockLane, type DockLaneOptions, type DockRegions } from "../lanes";
import { solve } from "../solve";
import type { LandingCase, LandingCaseFrame } from "./landing-types";
import { dockedIn, layoutIssues } from "./run";

/**
 * The hand rule's floor, px: while a lane holds, the landing lies at least this near the pointer, however close the
 * adjacent landings are (`handBound`).
 */
export const HAND_TRAIL = 48;
/** The floor on the single frame before a hop (the next frame holds another spot of the same lane), px. */
export const HAND_TRAIL_BEFORE_HOP = 56;
/** The margin a landing model keeps past a boundary between two spots before it hops, px: the spot margin. */
export const HAND_MARGIN = 6;

/**
 * The hand rule's bound, px: `max(floor, g / 2 + 6)`, the floor 48 (`HAND_TRAIL`), 56 on the frame before a hop
 * (`HAND_TRAIL_BEFORE_HOP`). `g` is the gap along the lane between the facing edges of the two adjacent landings the
 * pointer lies between (a sliding spot's landing taken at the end of its range that faces the next spot); 0 where the
 * pointer lies over a landing. `lanes()` cuts between two adjacent spots halfway between their landings, and a spot
 * changes 6 px (`HAND_MARGIN`) past the cut, so the landing is never further from the pointer than half the gap plus the
 * margin. Over a docked item much longer than the held one no landing lies inside it: `g` is about the item's length
 * less the held one's, plus a gutter.
 */
export function handBound(gap: number, beforeHop = false): number {
  return Math.max(beforeHop ? HAND_TRAIL_BEFORE_HOP : HAND_TRAIL, gap / 2 + HAND_MARGIN);
}

/**
 * How near a lane's rect the pointer is in open space for a Near guide of that lane to show, px: the landing model's
 * default `approach.reach`, the entry margin (`LANDING_MARGINS.exit`; in open space, where the lane share caps no
 * distance). A host that sets a larger `approach.reach` does not play the rows that check `nearGuides`.
 */
export const NEAR_REACH = 12;

/** A hand faster than this, px/ms, may leave a hop that reflows the window for later (the landing model's `gates.stepSpeed`, 0.375 px/ms). */
export const HAND_FAST = 0.375;

const gapTo = (r: Rect, p: Point): number => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.width)), Math.max(r.y - p.y, 0, p.y - (r.y + r.height)));

/** `a` lies in `b` or on its edge (a zero-thick line on it counts). */
const touches = (a: Rect, b: Rect): boolean => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

const lo = (r: Rect, axis: "x" | "y"): number => (axis === "x" ? r.x : r.y);
const len = (r: Rect, axis: "x" | "y"): number => (axis === "x" ? r.width : r.height);
/** How far `p` is from the stretch `[a, b]`, 0 inside it. */
const outside = (a: number, b: number, p: number): number => Math.max(a - p, 0, p - b);

/**
 * What the hand rule reads for a row: the lane's spots in the layout of the spot a frame holds, and the docked items
 * (the held one lifted) a pointer may be over. Both computed once per row and per spot.
 */
function handRule(row: LandingCase, before: DockLayout | undefined, stretchPositions: DockLaneOptions["stretchPositions"]) {
  const previous = before ?? solve(row.state);
  const own = previous.items[row.item];
  const press = row.path[0]!;
  const options: DockLaneOptions = { previous, ...(own ? { grab: { x: press.x - own.rect.x, y: press.y - own.rect.y } } : {}), ...(stretchPositions ? { stretchPositions } : {}) };
  const drag = dockDrag(row.state, row.item, options);
  return {
    /**
     * The grab's share along the lane, as the landing model takes it: of the item's longer side along the lane when it
     * lies along it, else the middle (a sliding landing starts at the pointer less the share of its own length).
     */
    share(axis: "x" | "y"): number {
      if (!own) return 0.5;
      const long: "x" | "y" = own.rect.width >= own.rect.height ? "x" : "y";
      const size = len(own.rect, long);
      const g = long === "x" ? press.x - own.rect.x : press.y - own.rect.y;
      return axis === long && size > 0 && Number.isFinite(g) ? Math.min(1, Math.max(0, g / size)) : 0.5;
    },
    /** The lane `lane` with `spot` held (its stretches in that spot's layout, `spotsOf`); as seen when the lane has no such spot (another host's ids). */
    laneOf(lane: string, spot: string): DockLane | undefined {
      const seen = drag.regions.lanes.find((l) => l.id === lane);
      const spots = seen?.spots.some((s) => s.id === spot) ? drag.spotsOf(spot) : null;
      return seen && spots ? { ...seen, spots } : seen;
    },
    /**
     * `g`, px: the gap along the lane between the facing edges of the two adjacent landings the pointer `p` lies between
     * (a sliding spot's landings span its range); 0 where the pointer lies over a landing, or outside all of them.
     */
    gapAt(lane: DockLane, p: number): number {
      const spans = lane.spots
        .map((s): [number, number] => {
          const w = len(s.landing, lane.axis);
          return s.slide ? [Math.min(s.slide.from, s.slide.to), Math.max(s.slide.from, s.slide.to) + w] : [lo(s.landing, lane.axis), lo(s.landing, lane.axis) + w];
        })
        .sort((x: [number, number], y: [number, number]) => x[0] - y[0]);
      let end = -Infinity;
      for (const [a, b] of spans) {
        if (Number.isFinite(end) && end < p && p < a) return a - end;
        end = Math.max(end, b);
      }
      return 0;
    },
  };
}

/** The furthest the landing gets from the pointer while a lane holds it and the pointer moves. */
export const worstTrail = (frames: readonly LandingCaseFrame[]): number => Math.max(0, ...frames.filter((f) => f.moving && f.region === "lane" && f.landing).map((f) => gapTo(f.landing!, f.point)));

/** Where `item` lies in `after` against where it lay in `before`: its edge, its order there and its rect. */
function homeIssues(item: string, before: DockLayout, after: DockLayout): string[] {
  const a = before.items[item];
  const b = after.items[item];
  if (!a) return [`${item} is not in the layout at the press`];
  if (!b) return [`${item} is not in the layout after the release`];
  const out: string[] = [];
  const where = (it: typeof a): string => (it.floating ? "floating" : it.inMenu ? `in ${it.edge ?? "no"} menu` : (it.edge ?? "nowhere"));
  if (where(a) !== where(b)) out.push(`${item} ends ${where(b)}, not where it was (${where(a)})`);
  else if (a.edge && dockedIn(before, a.edge).join(",") !== dockedIn(after, a.edge).join(","))
    out.push(`${a.edge} holds ${dockedIn(after, a.edge).join(", ")}, not ${dockedIn(before, a.edge).join(", ")} as at the press`);
  const r0 = a.rect;
  const r1 = b.rect;
  if (Math.max(Math.abs(r0.x - r1.x), Math.abs(r0.y - r1.y), Math.abs(r0.width - r1.width), Math.abs(r0.height - r1.height)) > 0.5)
    out.push(`${item} is at ${Math.round(r1.x)},${Math.round(r1.y)} ${Math.round(r1.width)}x${Math.round(r1.height)}, not where it was (${Math.round(r0.x)},${Math.round(r0.y)} ${Math.round(r0.width)}x${Math.round(r0.height)})`);
  return out;
}

/**
 * The Near guides' rule over `frames` (`LandingCase.moving.nearGuides`): on every frame that shows a guide of lane L,
 * (a) L holds the pointer (the frame's lane is L, in its lane or on its own refused stretch), or (b) L is pending, or
 * (c) the pointer is in open space within `NEAR_REACH` of where L is hit (its `hits`, as `lanes()` gives them for the
 * row's state). Anything
 * else is a guide for a place the pointer cannot enter: over a refused place outside L, or in open space further off.
 * The frames of a host that doesn't report guides show none, so nothing is checked. Exported so a sweep of paths can
 * check them all with it.
 */
export function nearGuideIssues(row: LandingCase, frames: readonly LandingCaseFrame[], before?: DockLayout, stretchPositions?: DockLaneOptions["stretchPositions"]): string[] {
  const out: string[] = [];
  let seen: DockRegions | undefined;
  /** Where a lane is hit, as seen (the model measures the approach to it so over open space, where no spot is held). */
  const hitsOf = (lane: string): readonly Rect[] | undefined => {
    if (!seen) {
      const previous = before ?? solve(row.state);
      const own = previous.items[row.item];
      const press = row.path[0]!;
      seen = lanes(row.state, row.item, { previous, ...(own ? { grab: { x: press.x - own.rect.x, y: press.y - own.rect.y } } : {}), ...(stretchPositions ? { stretchPositions } : {}) });
    }
    return seen.lanes.find((l) => l.id === lane)?.hits;
  };
  for (const f of frames) {
    if (!f.guides || f.guides.length === 0) continue;
    for (const lane of new Set(f.guides.map((g) => g.lane))) {
      const holds = f.lane === lane && (f.region === "lane" || f.region === "refused");
      const hits = f.region === "open" && !holds && f.pending !== lane ? hitsOf(lane) : undefined;
      const near = hits !== undefined && hits.some((r) => gapTo(r, f.point) <= NEAR_REACH + 0.5);
      if (holds || f.pending === lane || near) continue;
      out.push(`at ${Math.round(f.point.x)},${Math.round(f.point.y)}: a Near guide of ${lane} over ${f.region}${f.lane ? ` in ${f.lane}` : ""}, where the pointer neither holds ${lane}, nor is pending in it, nor is in open space within ${NEAR_REACH} px of it`);
      break;
    }
    if (out.length >= 4) break;
  }
  return out;
}

/** How many times the lane whose guides show changes between two lanes along `frames`, the frames showing none skipped. */
function guideSwitches(frames: readonly LandingCaseFrame[]): number {
  let n = 0;
  let was: string | undefined;
  for (const f of frames) {
    if (!f.moving || !f.guides || f.guides.length === 0) continue;
    const now = [...new Set(f.guides.map((g) => g.lane))].sort().join("+");
    if (was !== undefined && now !== was) n++;
    was = now;
  }
  return n;
}

/**
 * What differs between a row and what its host played. `before` is the host's layout at the press (a row's `home`
 * compares with it); absent, the row's state as solved.
 */
export function landingIssues(row: LandingCase, frames: readonly LandingCaseFrame[], layout: DockLayout, before?: DockLayout, stretchPositions?: DockLaneOptions["stretchPositions"]): string[] {
  const out: string[] = [];
  const m = row.moving;
  if (frames.length === 0) return ["no frames"];
  const hand = m?.hand ? handRule(row, before, stretchPositions) : undefined;
  if (m)
    for (const [i, f] of frames.entries()) {
      if (!f.moving) continue;
      const at = `at ${Math.round(f.point.x)},${Math.round(f.point.y)}`;
      const next = frames[i + 1];
      const beforeHop = !!next && next.region === "lane" && f.region === "lane" && next.lane === f.lane && next.spot !== f.spot;
      const bound = beforeHop && m.trailBeforeHop !== undefined ? m.trailBeforeHop : m.trail;
      if (m.lane !== undefined && (f.region !== "lane" || f.lane !== m.lane)) out.push(`${at}: ${f.region}${f.lane ? ` in ${f.lane}` : ""}, not the lane ${m.lane}`);
      if (m.notLanes && f.lane && m.notLanes.includes(f.lane)) out.push(`${at}: held ${f.lane}`);
      if (m.notRegions && m.notRegions.includes(f.region)) out.push(`${at}: ${f.region}`);
      for (const g of m.noGuideIn ? (f.guides ?? []) : []) if (m.noGuideIn!.some((r) => touches(g.rect, r))) out.push(`${at}: the guide ${g.id} where nothing lands`);
      if (bound !== undefined && f.region === "lane" && f.landing && gapTo(f.landing, f.point) > bound + 0.5) out.push(`${at}: the landing ${Math.round(gapTo(f.landing, f.point))} px from the pointer (at most ${bound}${beforeHop ? ", the frame before a hop" : ""})`);
      if (hand && f.region === "lane" && f.lane && f.spot && f.landing) {
        const lane = hand.laneOf(f.lane, f.spot);
        if (lane) {
          const p = lane.axis === "x" ? f.point.x : f.point.y;
          const l = f.landing;
          const gap = hand.gapAt(lane, p);
          const limit = handBound(gap, beforeHop);
          const d = gapTo(l, f.point);
          if (d > limit + 0.5) out.push(`${at}: the landing ${Math.round(d)} px from the pointer (at most ${Number(limit.toFixed(1))}${beforeHop ? ", the frame before a hop" : ""}${gap > 0 ? `, between landings ${Math.round(gap)} px apart` : ""})`);
          // The nearest landing of the lane: every other spot's, a sliding one where the hand holds it. A landing that
          // overlaps or touches the held one (no more than half a pixel apart) is the same place: overlapping ones
          // (spots a pitch apart) are cut at the grab, touching ones where they meet, so in either the pointer may lie
          // up to the grab inside the other. A hand faster than the model's `step` may leave a hop that reflows the
          // window for later. Neither the same place nor such a frame is compared.
          const prev = frames[i - 1];
          const quick = !!prev && Math.hypot(f.point.x - prev.point.x, f.point.y - prev.point.y) / Math.max(f.t - prev.t, 1e-6) > HAND_FAST;
          if (!quick) {
            const a = lo(l, lane.axis);
            const w0 = len(l, lane.axis);
            const here = outside(a, a + w0, p);
            let worst: { by: number; id: string; there: number } | undefined;
            for (const s of lane.spots) {
              const w = len(s.landing, lane.axis);
              const start = s.slide ? Math.min(Math.max(p - hand.share(lane.axis) * w, Math.min(s.slide.from, s.slide.to)), Math.max(s.slide.from, s.slide.to)) : lo(s.landing, lane.axis);
              if (Math.min(a + w0, start + w) - Math.max(a, start) > -0.5) continue;
              const there = outside(start, start + w, p);
              if (here - there > 2 * HAND_MARGIN + 0.5 && (!worst || here - there > worst.by)) worst = { by: here - there, id: s.id, there };
            }
            if (worst) out.push(`${at}: the landing ${Math.round(here)} px from the pointer along ${f.lane}, not the nearest landing (${worst.id}, ${Math.round(worst.there)} px)`);
          }
        } else {
          // A lane `lanes()` doesn't give for the row (another host's ids): no gap is known, so the floor holds.
          const limit = handBound(0, beforeHop);
          const d = gapTo(f.landing, f.point);
          if (d > limit + 0.5) out.push(`${at}: the landing ${Math.round(d)} px from the pointer (at most ${limit}${beforeHop ? ", the frame before a hop" : ""}; the lane ${f.lane} is not one lanes() gives)`);
        }
      }
      if (out.length >= 4) break;
    }
  if (m?.nearGuides) out.push(...nearGuideIssues(row, frames, before, stretchPositions));
  if (m?.guideSwitches !== undefined) {
    const n = guideSwitches(frames);
    if (n > m.guideSwitches) out.push(`the guides switch lane ${n} times along the path (at most ${m.guideSwitches})`);
  }
  const last = frames.at(-1)!;
  if (row.end) {
    if (last.region !== row.end.region) out.push(`the last frame is ${last.region}, not ${row.end.region}`);
    if (row.end.pending !== undefined && (last.pending ?? null) !== row.end.pending) out.push(`the last frame has ${last.pending ?? "no lane"} pending, not ${row.end.pending ?? "no lane"}`);
    if (row.end.landing) {
      if (!last.landing) out.push("the last frame lands nowhere");
      else for (const k of ["x", "y", "width", "height"] as const) if (row.end.landing[k] !== undefined && Math.abs(last.landing[k] - row.end.landing[k]) > 0.5) out.push(`the last frame's landing ${k} is ${Math.round(last.landing[k])}, not ${row.end.landing[k]}`);
    }
    if (row.end.lane !== undefined && last.lane !== row.end.lane) out.push(`the last frame holds ${last.lane ?? "no lane"}, not ${row.end.lane ?? "no lane"}`);
    if (row.end.spot !== undefined && last.spot !== row.end.spot) out.push(`the last frame's spot is ${last.spot ?? "none"}, not ${row.end.spot}`);
  }
  if (row.layout) out.push(...layoutIssues(row.layout, layout));
  if (row.home) out.push(...homeIssues(row.item, before ?? solve(row.state), layout));
  return out;
}
