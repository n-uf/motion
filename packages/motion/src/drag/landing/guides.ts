/**
 * Which lanes' place guides a frame names, and the held place each stands for. The geometry draws them; the model does
 * none (docs/motion.md, "The landing model", Guides).
 */
import type { Point } from "../../shapes";
import type { LandingRegion } from "../region";
import { alongOf, distanceToLane, laneIn, pick } from "./lanes";
import type { LandingConfig, LandingState } from "./state";
import type { LandingFrame, LandingHeld, LandingLane } from "./types";

/** The lane nearest `p` (the first of equals) and how far its hit area lies, or none. */
function nearestLane(lanes: readonly LandingLane[], p: Point): { readonly lane: LandingLane | null; readonly d: number } {
  let lane: LandingLane | null = null;
  let d = Infinity;
  for (const l of lanes) {
    const dl = distanceToLane(l, p);
    if (dl < d) {
      lane = l;
      d = dl;
    }
  }
  return { lane, d };
}

/**
 * The lanes whose guides show, each with the held place its guide stands for. `"near"`: the Near lane only; `"all"`: every
 * lane. The Near lane held stands for the frame's held place; pending or approached, for the held place the pointer would
 * land in there (the spot it picks along it), so its guide before entry is its mark after it. Every other lane stands for
 * the frame's held place (the screen).
 */
export function guidesFor(c: LandingConfig, s: LandingState, p: Point, region: LandingRegion, shift: boolean, pending: string | null, held: LandingHeld | null): LandingFrame["guides"] {
  if (c.guides === "off" || shift) return [];
  const near = nearLane(c, s, p, region, pending);
  const wouldLand = (l: LandingLane): LandingHeld | null => {
    if (l.id === s.laneId) return held;
    const spot = pick(l, alongOf(l, p));
    return spot ? { kind: "spot", lane: l.id, spot: spot.id, point: p } : held;
  };
  if (c.guides === "near") return near ? [{ lane: near.id, held: wouldLand(near) }] : [];
  // "all": with no Near lane, the lane nearest the pointer within `reach` stands for its would-land held place too, for the
  // corner only (it isn't made Near, pending or enterable): its guide is what entry draws, and it owns the corners it
  // meets. The switch lies exactly at `reach` of its hit area.
  let owner = near;
  if (!owner) {
    let d = c.approach.reach;
    for (const l of s.base.lanes) {
      const dl = distanceToLane(l, p);
      if (dl <= d) {
        owner = l;
        d = dl;
      }
    }
  }
  return s.base.lanes.map((l) => ({ lane: l.id, held: owner && l.id === owner.id ? wouldLand(l) : held }));
}

/**
 * The lane whose guides the Near rule shows, or null: the held lane (also over its own refused stretch), else the pending
 * one, else, with the pointer in open space, the approached one (kept with hysteresis).
 */
function nearLane(c: LandingConfig, s: LandingState, p: Point, region: LandingRegion, pending: string | null): LandingLane | null {
  const { approach, margins } = c;
  // The held lane's, also over its own refused stretch; past its corner hold it has no spot, so no guide (a guide marks a
  // landing, and no release lands there): the pending lane's shows.
  if ((region === "lane" || region === "refused") && s.laneId && !s.farHeld) {
    s.approached = s.laneId;
    return laneIn(s.base, s.laneId) ?? null;
  }
  // The pending lane's: the pointer is inside it, its gate not passed (the place under it, a refused one too, is its).
  if (pending) {
    s.approached = pending;
    return laneIn(s.base, pending) ?? null;
  }
  // Only in open space the approach counts: over a refused place outside every lane, or nowhere, no lane's guides show.
  if (region !== "open") {
    s.approached = null;
    return null;
  }
  const best = nearestLane(s.base.lanes, p);
  // The approached lane: the nearest within reach, kept until another is clearly nearer or it is past `keep` (at least
  // `reach`: a lane acquired within reach is never dropped at once). Acquired only within `max(reach - margins.spot,
  // reach / 2)`, so a pointer wobbling at the reach's edge never blinks the guide (a band between acquiring and letting
  // go), and a small reach or wide touch margins still leave half the reach to acquire in.
  const acquire = Math.max(0, approach.reach - margins.spot, approach.reach / 2);
  const kept = laneIn(s.base, s.approached);
  if (kept) {
    const d = distanceToLane(kept, p);
    if (d > Math.max(approach.keep, approach.reach)) s.approached = null;
    else if (best.lane && best.lane.id !== kept.id && best.d + approach.nearer < d) s.approached = best.d <= acquire ? best.lane.id : null;
  } else s.approached = best.lane && best.d <= acquire ? best.lane.id : null;
  return laneIn(s.base, s.approached) ?? null;
}
