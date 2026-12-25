/**
 * Which lane and spot the pointer holds after a sample, and what region that is: the item's own lane in the lift zone, the
 * held lane while it holds, else the lane a gate lets it enter, else what lies under it. The rules are in docs/motion.md,
 * "The landing model".
 */
import type { Point, Rect } from "../../shapes";
import { distanceTo, inLiftZone, inRect } from "../kinematics";
import type { LandingRegion } from "../region";
import { alongOf, depthIn, distanceToLane, hitAt, inLane, intoLane, laneIn, lanesTouch, nearHits, overRefusedStretch, pick, reachInto, spotIn, touchesLane } from "./lanes";
import type { Sample } from "./sample";
import { heldLaneOf, type LandingConfig, type LandingState } from "./state";
import type { LandingLane, LandingRegions, LandingSpot } from "./types";

export interface Choice {
  readonly region: LandingRegion;
  /** The lane the pointer is inside and hasn't entered, or null. */
  readonly pending: string | null;
}

/** The gates a lane is entered by, as they read this sample. */
interface Gates {
  /** Its own gate: the slow path along it, or a still step deep enough inside it. */
  readonly gate: (l: LandingLane) => boolean;
  /** A slide along it (a touching lane's takeover). */
  readonly slid: (l: LandingLane) => boolean;
  /** A slow step over a place that takes nothing, in no other lane. */
  readonly overRefused: (l: LandingLane) => boolean;
  /** The lanes the pointer is inside (within the lift zone an owning lane is no lane at all). */
  readonly lanesHere: readonly LandingLane[];
}

function gatesAt(c: LandingConfig, s: LandingState, regions: LandingRegions, at: Sample): Gates {
  const { gates, laneShare } = c;
  const { p, step, settled } = at;
  // (The still gate, like the over-refused rule, waits for a flung hand to settle. Its depth is at most `laneShare` of the
  // lane's thickness, so a thin lane's middle third takes a rest.)
  const gate = (l: LandingLane): boolean =>
    (s.pathIn.get(l.id) ?? 0) >= gates.path || (depthIn(l, p, regions.stage) >= intoLane(l, p, gates.depth, laneShare) && step <= gates.stillSpeed && settled);
  // A fling (the hand's speed above `slideSpeed`) is no entry, along the lane as well as across it.
  const slid = (l: LandingLane): boolean => {
    const sl = s.slide.get(l.id);
    return !!sl && sl.along >= gates.path && sl.across * 3 <= sl.along && s.hand.speed <= gates.slideSpeed;
  };
  const lanesHere = regions.lanes.filter((l) => inLane(l, p) && !(l.owns && s.nearLift));
  // The over-refused rule: over a place that takes nothing reaching past the lane (a column's panel under an empty rail's
  // band), in no other lane, a lane is entered on a slow step only (a fly-through opens no room). Entering reads it, and so
  // does a touching lane's takeover: a held lane never pre-empts it.
  // (Within a lane: within its `rect`, where it is drawn, the one question of layout `rect` answers: a column's panel that
  // reaches into a new-column line's zone cut out of its hit area is still the column's own.)
  const within = (b: Rect, l: LandingLane): boolean => b.x >= l.rect.x - 1 && b.y >= l.rect.y - 1 && b.x + b.width <= l.rect.x + l.rect.width + 1 && b.y + b.height <= l.rect.y + l.rect.height + 1;
  const overRefused = (l: LandingLane): boolean =>
    Number.isFinite(step) && step <= gates.stepSpeed && settled && lanesHere.length === 1 && [...regions.blocked, ...regions.refused].some((b) => inRect(b, p) && !within(b, l));
  return { gate, slid, overRefused, lanesHere };
}

/**
 * The held lane's margins at `p`: the lanes touching it that may take the pointer (past its exit margin into them), and how
 * far past its hit area it holds.
 */
function holdOf(c: LandingConfig, regions: LandingRegions, held: LandingLane, p: Point): { readonly touching: readonly LandingLane[]; readonly exit: number } {
  const { margins, laneShare } = c;
  // Lane to lane: inside the lanes touching the held one, past the held lane's exit margin into them (inside it the held
  // lane holds, P1), the held lane still holds until one of those lanes' own gate passes, then that lane takes it (the
  // first such, in the regions' order). Never the float between them, never a fly-through's room. The margin reaches at
  // most `laneShare` into each of them: where the pointer is inside several (a corner), the thinnest one's sets it, so the
  // middle third of every lane is free of the held lane's hold. A lane that doesn't touch the held one gets no cap:
  // nothing would hold the pointer past it, and lane to lane never passes through the float.
  const all = regions.lanes.filter((l) => l.id !== held.id && inLane(l, p) && lanesTouch(l, held));
  const exitInto = all.reduce((m, l) => intoLane(l, p, m, laneShare), margins.exit);
  const touching = !nearHits(held, p, exitInto) ? all : [];
  // The same cap over a place that takes nothing beside the held lane: where no touching lane lies under the pointer, the
  // hold reaches at most `laneShare` into a blocked or refused rect that touches the held lane (its thickness the way the
  // pointer reaches into it: across a bar beside the held lane, along a rect past its end; inside several, the thinnest
  // one's), so a thin bar that takes nothing (a full title bar) shows its refusal from its middle third on. Open space,
  // and a rect that doesn't touch the held lane, keep the full `exit`: the hold never passes through the float.
  const exit =
    all.length === 0
      ? [...regions.blocked, ...regions.refused].filter((b) => inRect(b, p) && touchesLane(b, held)).reduce((m, b) => reachInto(b, hitAt(held, p), p, m, laneShare), margins.exit)
      : margins.exit;
  return { touching, exit };
}

/** The lane and spot after this sample (`s.laneId`, `s.spotId`), and the region they make. */
export function choose(c: LandingConfig, s: LandingState, regions: LandingRegions, at: Sample): Choice {
  const { p } = at;
  if (!inRect(regions.stage, p)) {
    // Outside the stage: nowhere, and the lane is let go.
    s.laneId = s.spotId = null;
    return { region: "nowhere", pending: null };
  }
  const held = laneIn(regions, s.laneId);
  const hold = held ? holdOf(c, regions, held, p) : { touching: [], exit: 0 };
  // The zone is held, like a held lane: the drag starts in it, leaves it past `lift` of the lift point and re-enters it
  // only within `lift - spot`, so a wobble at its edge never flips a cut that lies near the press.
  if (s.liftAt) s.nearLift = inLiftZone(p, s.liftAt, s.nearLift ? c.liftZone : Math.max(0, c.liftZone - c.margins.spot));
  const { nearLift } = s;
  const g = gatesAt(c, s, regions, at);
  // A lane that owns its rect (a rail drop strip) takes the pointer inside it from any lane it overlaps, a held one too,
  // once its own gate passes (so a pass across it opens nothing), and only once the pointer came into it (it has been
  // outside it since the lift): a press in a column's outer edge, or a slow reorder along it, stays in the column. Never
  // within `lift` of where the item was lifted: away and back there is home, wherever a strip lies, while the rest of the
  // strip (all of it over a lone panel's own place) still takes it.
  const owner = nearLift ? undefined : regions.lanes.find((l) => l.owns && l.id !== held?.id && s.cameIn.has(l.id) && inLane(l, p) && g.gate(l));
  // The lift zone is the item's own lane's: within `lift` of where it was lifted, in whatever lane the pointer came
  // through, the lane choice is the home lane (when the pointer lies in it, as the lift point did), and its spot the item's
  // own. So away and back to the lift point is home on every layout, a plain lane's band lying over the home lane's corner
  // included.
  const ownLane = nearLift && c.home ? laneIn(regions, c.home.lane) : undefined;
  if (ownLane && inLane(ownLane, p)) {
    s.farHeld = false;
    // (Its spot is the item's own: the home spot owns the zone, so a pointer coming in a few px short of the lift point, or
    // held at its edge by a grab at the item's far end, is not on a neighbor's stretch; a lane that lost the id picks along
    // it as entering does.)
    return enter(s, ownLane, spotIn(ownLane, c.home!.spot) ?? pick(ownLane, alongOf(ownLane, p)));
  }
  const next = owner ?? hold.touching.find((l) => g.gate(l) || g.slid(l) || g.overRefused(l));
  if (held && !next && (hold.touching.length > 0 || nearHits(held, p, hold.exit))) return keep(c, s, regions, held, at);
  // (Past the corner hold belongs to the held lane's hold: any other branch lets it go.)
  s.farHeld = false;
  s.laneId = s.spotId = null;
  return outside(c, s, regions, at, g, next);
}

/** `lane` is held from now on, at `spot` (null over a refused stretch). */
function enter(s: LandingState, lane: LandingLane, spot: LandingSpot | null): Choice {
  s.laneId = lane.id;
  s.spotId = spot?.id ?? null;
  return { region: spot ? "lane" : "refused", pending: null };
}

/** The held lane keeps the pointer: its spot along it, or none past its corner hold. */
function keep(c: LandingConfig, s: LandingState, regions: LandingRegions, held: LandingLane, at: Sample): Choice {
  const { margins, gates } = c;
  const { p, step } = at;
  // The hold through a touching lane is for crossing a corner: more than `exit + path` from the held lane's hit area (the
  // nearest hit rect: a slow slant across a strip into the column beside it, a fling up a rail that didn't enter it), the
  // held lane keeps no spot: the lane kept, no spot, no landing, and the touching lane pending, so a host shows no tag (the
  // place takes the item, a moment later) and a release goes home. Its guide goes with its spot: the pending lane's shows
  // (`nearLane`). Sticky, like the lift zone: set past `exit + path`, cleared only within `exit + path - spot`, so a wobble
  // at its edge never flips it; back within it, spot and guide return.
  const d = distanceToLane(held, p);
  s.farHeld = s.farHeld ? d > margins.exit + gates.path - margins.spot : d > margins.exit + gates.path;
  const far = s.farHeld;
  const spot = far ? null : along(c, s, held, p, step);
  s.spotId = spot?.id ?? null;
  // Past its own rect, a held lane that refuses still holds (lane to lane never passes through the float), but the pointer
  // is in another lane it hasn't entered yet: that lane is pending, so a host shows no "Can't go here" in a lane's first
  // pixels when the pointer comes in over a refused stretch next to it, nor past the corner hold. Past the corner hold, a
  // lane's own refused stretch takes nothing, so it is no pending lane there: with none left, the frame is refused with
  // nothing pending, and the host says so.
  let pending: string | null = null;
  if (!spot && !inLane(held, p)) {
    const others = regions.lanes.filter((l) => l.id !== held.id && inLane(l, p) && !(far && overRefusedStretch(l, p)));
    if (others.length > 0) pending = pendingIn(c, s, others, p, regions.stage);
  }
  return { region: spot ? "lane" : "refused", pending };
}

/** No lane held: `next` (a lane that takes it over) or a lane entered by a gate, else what lies under the pointer. */
function outside(c: LandingConfig, s: LandingState, regions: LandingRegions, at: Sample, g: Gates, next: LandingLane | undefined): Choice {
  const { gates } = c;
  const { p, step, settled } = at;
  const { gate, overRefused, lanesHere } = g;
  // Entering: a touching lane at once, else the path gate or the still gate; at a tie, the lane the pointer is deeper in.
  // Over a refused place (a lane's band over a column that takes nothing, an empty side rail's) a lane is entered at once,
  // never on the lift: there is nothing else the pointer can mean there, and nothing to fly through to.
  // (Over something that takes nothing reaching past the lane, a column's panel under an empty rail's band, and in no other
  // lane; a drawn bar's own rect and its items lie within it, so its gate holds.)
  let entered: LandingLane | null = next ?? null;
  if (!entered)
    for (const l of lanesHere) {
      const deep = depthIn(l, p, regions.stage);
      if ((gate(l) || overRefused(l)) && (!entered || deep > depthIn(entered, p, regions.stage))) entered = l;
    }
  // Refusal holds no lane shut, just off a refused place too: while what the pointer was on the way in is refused and it is
  // inside exactly one lane, that lane is entered on the first slow step that ends in it (the step that brought it in
  // counts; never the lift, a fast step, or a flung hand not yet settled, as over a refused place).
  if (!entered && s.wayInRefused && lanesHere.length === 1 && Number.isFinite(step) && step <= gates.stepSpeed && settled) entered = lanesHere[0]!;
  if (entered) return enter(s, entered, pick(entered, alongOf(entered, p)));
  // Inside a lane not entered yet: no refused place to say so of, whatever lies under it.
  const pending = lanesHere.length > 0 ? pendingIn(c, s, lanesHere, p, regions.stage) : null;
  return { region: under(s, regions, p), pending };
}

/** What lies under a pointer that holds no lane. */
function under(s: LandingState, regions: LandingRegions, p: Point): LandingRegion {
  if (regions.refused.some((r) => inRect(r, p))) return "refused";
  if (inRect(regions.content, p) && !regions.blocked.some((b) => inRect(b, p))) return "open";
  // Inside a lane not yet entered: what it was (on the way in, the document's float).
  if (regions.lanes.some((l) => inLane(l, p))) return s.previous === "lane" ? "open" : s.previous;
  return "refused";
}

/**
 * The pending lane among `here` (the lanes the pointer is strictly inside): the one pending on the last frame while it is
 * among them, until another is deeper by `margins.spot`; else the deepest. So at a corner where two lanes overlap a wobble
 * never flips the pending lane, nor its guides.
 */
function pendingIn(c: LandingConfig, s: LandingState, here: readonly LandingLane[], p: Point, stage: Rect): string {
  const deepest = here.reduce((a, b) => (depthIn(b, p, stage) > depthIn(a, p, stage) ? b : a));
  const kept = here.find((l) => l.id === s.lastPending);
  return kept && depthIn(deepest, p, stage) <= depthIn(kept, p, stage) + c.margins.spot ? kept.id : deepest.id;
}

/** Along a held lane: the spot after hysteresis, the step gate and the fixed-point check. */
function along(c: LandingConfig, s: LandingState, lane: LandingLane, p: Point, step: number): LandingSpot | null {
  const { margins, gates } = c;
  const held = heldLaneOf(s, lane, s.spotId);
  const a = alongOf(held, p);
  const now = spotIn(held, s.spotId);
  const cand = pick(held, a);
  if (!cand) return null;
  if (!now || cand.id === now.id) return cand;
  // Past the boundary by the margin, the same everywhere (a wobble within it never flips the spot); where the change moves
  // another item, on a slow enough step. Else the last spot holds.
  const past = a < now.along[0] - margins.spot || a > now.along[1] + margins.spot;
  const reflows = now.others === undefined || now.others !== cand.others;
  if (!past) return now;
  // A fast reflowing change waits for a slow step, unless the held landing already trails the pointer by `trail`: the item
  // chases only as far as it must, so a fast hand across docked items never leaves it far behind.
  if (reflows && step > gates.stepSpeed && distanceTo(s.landingOf({ kind: "spot", lane: lane.id, spot: now.id, point: p }) ?? now.landing, p) <= gates.trail) return now;
  // The fixed point: with the candidate held (its room open), the pointer still picks it along the lane.
  if (s.spotsOf && reflows) {
    const lane2 = heldLaneOf(s, lane, cand.id);
    if (pick(lane2, alongOf(lane2, p))?.id !== cand.id) return now;
  }
  return cand;
}
