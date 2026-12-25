/**
 * One sample of the pointer: how it moved (its step, whether a fling has settled) and the path it has made inside each
 * lane. The rules are in docs/motion.md, "The landing model" (Time; The hand's speed).
 */
import type { Point } from "../../shapes";
import { acrossOf, alongOf, entryInto, inLane, lerp, onStageEdge, ontoStage } from "./lanes";
import type { LandingConfig, LandingState } from "./state";
import type { LandingRegions } from "./types";

export interface Sample {
  /** The pointer, onto the stage's edge where it lies past it by at most `edge`. */
  readonly p: Point;
  /** The pointer as it moved. */
  readonly raw: Point;
  /** The sample before, the same two ways, or null. */
  readonly from: Point | null;
  readonly fromRaw: Point | null;
  /** The pointer's speed on its last step, px/ms: 0 once still, Infinity where unknown. */
  readonly step: number;
  /** No fling the hand hasn't settled from: the slow-step gates (still, over-refused) count. */
  readonly settled: boolean;
}

export function takeSample(c: LandingConfig, s: LandingState, raw: Point, t: number): Sample {
  const { gates } = c;
  // Past the stage by up to `edge`: on its edge. Beyond: nowhere (kept as is).
  const p = ontoStage(s.base.stage, raw, c.margins.edge) ?? raw;
  const step = stepOf(c, s, p, raw, t);
  // Settled again once slow for `pause` since the fling: only then do the slow-step gates (still, over-refused) count.
  // On the stage's edge a fling is taken at once, as the still gate's `rest` says: the edge is where a fling docks.
  if (s.flung && s.slowFrom !== null && t - s.slowFrom >= gates.pause) s.flung = false;
  const settled = !s.flung || onStageEdge(s.base.stage, p);
  // `fromRaw`: a fling off the stage's edge moves across a lane there though its clamped point doesn't.
  const sample: Sample = { p, raw, from: s.last?.p ?? null, fromRaw: s.last?.raw ?? null, step, settled };
  s.last = { p, raw, t };
  return sample;
}

/**
 * The step: the pointer's speed as it moved (a fling past the edge isn't still) since the last point that differed, px/ms.
 * A repeated point (a host updating per frame, or a gap between sparse samples) keeps the last step until the pointer has
 * stayed put for `rest` ms after a slow step or on the stage's edge, else for `pause` ms; only then is it still. A hand
 * moving fast with samples far apart is never still between them.
 */
function stepOf(c: LandingConfig, s: LandingState, p: Point, raw: Point, t: number): number {
  const { gates } = c;
  const { hand, moved } = s;
  if (!moved) {
    // The first point: how the pointer moves is unknown, never still (a lift over a lane's band doesn't enter it).
    s.moved = { raw, t };
    hand.reset();
    hand.push(raw, t);
    // (After `hide()` too, the lift point stays where the drag began.)
    s.liftAt ??= p;
    return (s.lastStep = Infinity);
  }
  if (raw.x === moved.raw.x && raw.y === moved.raw.y) {
    const since = t - moved.t;
    // The hand sees the pointer standing still: a gap it ends is a rest, whatever the pointer moves across it.
    hand.hold(t);
    // Resting: the hand has been still since its last sample.
    s.slowFrom ??= moved.t;
    return since >= gates.pause || (since >= gates.rest && (s.lastStep <= gates.stepSpeed || onStageEdge(s.base.stage, p))) ? 0 : s.lastStep;
  }
  s.moved = { raw, t };
  hand.push(raw, t);
  // The step across a gap (40 ms or `pause`, the smaller) may end a rest, so it says nothing about how the hand moves now:
  // unknown, never a slow step (a fling out of a rest docks nowhere on its first frame), unless it is no longer than
  // `HAND_SPEED.slowStep` (3) px (a hand creeping a pixel at a time, which is slow). The hand's speed reads across a gap
  // the pointer moved on through (frames the host lost), so a slide through it counts on. The release's own sample after
  // a time no frame drew (`unseen`) is unknown even as a crawl: a rest no frame drew counts nothing.
  const step = s.unseen ? Infinity : hand.step;
  s.lastStep = step;
  // A fling (the hand reading faster than `slideSpeed`) unsettles it; it is slow again from the last sample before it
  // reads slow (at most `stepSpeed`). A step the hand's speed can't read yet (the first after a rest) is neither.
  const speed = hand.speed;
  if (Number.isFinite(speed) && speed > gates.slideSpeed) {
    s.flung = true;
    s.slowFrom = null;
  } else if (!Number.isFinite(speed) || !Number.isFinite(step) || speed > gates.stepSpeed) s.slowFrom = null;
  else s.slowFrom ??= moved.t;
  return step;
}

/**
 * The path inside each lane: the part along the lane of slow steps from a point inside it to another (the step that
 * enters doesn't count, nor a fast one), so a crossing at `stepSpeed` or faster never enters by path at any angle. From a
 * held lane, a touching lane counts the path along it and across it while the hand reads steady and no faster than
 * `slideSpeed`: a brisk slide along it (across it at most a third as far as along) is no crossing. (The slow path counts
 * a step at most `stepSpeed`, as the hand's speed reads it: a jittered fling never; nor a step across a gap, which may end
 * a rest, though the hand's speed reads across frames the host lost.)
 */
export function countPaths(c: LandingConfig, s: LandingState, regions: LandingRegions, at: Sample): void {
  const { gates } = c;
  const { p, raw, from, fromRaw, step } = at;
  const { hand, pathIn, slide } = s;
  const slow = Number.isFinite(step) && (Number.isFinite(hand.speed) ? hand.speed <= gates.stepSpeed : step <= gates.stepSpeed);
  // Only a steady hand no faster than `slideSpeed` adds to the slide: a fling (or a hand gathering speed out of a rest or a
  // hesitation, or one the speed can't read yet) adds nothing and resets nothing. So a fling never counts, even where its
  // timestamps jitter, while a steady slide whose timestamps jitter keeps its count.
  // (Nor does the release's own sample after a time no frame drew: a crawl over it may read as frames the host lost.)
  const counts = !s.unseen && hand.steady && hand.speed <= gates.slideSpeed;
  for (const l of regions.lanes) {
    const was = from && inLane(l, from);
    const inL = inLane(l, p);
    const go = was ? Math.abs(alongOf(l, p) - alongOf(l, from)) : 0;
    const over = was && fromRaw ? Math.abs(acrossOf(l, raw) - acrossOf(l, fromRaw)) : 0;
    pathIn.set(l.id, inL ? (pathIn.get(l.id) ?? 0) + (slow ? go : 0) : 0);
    // The slide counts from where the pointer crossed into the lane: the step that enters adds its part inside it, so a
    // step the host lost frames of across the lane's edge counts what those frames would have.
    const u = !was && inL && from && fromRaw ? entryInto(l, from, p) : 0;
    const by =
      was ? { along: go, across: over }
      : u > 0 && from && fromRaw ? { along: Math.abs(alongOf(l, p) - alongOf(l, lerp(from, p, u))), across: Math.abs(acrossOf(l, raw) - acrossOf(l, lerp(fromRaw, raw, u))) }
      : { along: 0, across: 0 };
    const so = slide.get(l.id) ?? { along: 0, across: 0 };
    slide.set(l.id, !inL ? { along: 0, across: 0 } : counts ? { along: so.along + by.along, across: so.across + by.across } : so);
    if (l.owns && !inL) s.cameIn.add(l.id);
  }
}
