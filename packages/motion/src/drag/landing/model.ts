import type { Point } from "../../shapes";
import { isHeld } from "../../keys";
import type { DragKeys } from "../intent";
import type { LandingRegion } from "../region";
import { choose } from "./choose";
import { guidesFor } from "./guides";
import { alongOf, inLane, laneIn, pick, spotIn } from "./lanes";
import { countPaths, takeSample } from "./sample";
import { heldLaneOf, landingConfig, landingState, type LandingConfig, type LandingState } from "./state";
import type { LandingFrame, LandingGeometry, LandingHeld, LandingModel, LandingOptions, LandingRelease } from "./types";

/** The next frame: the sample, the paths it adds, the lane and spot it holds, and what a release lands there. */
function update(c: LandingConfig, s: LandingState, raw: Point, t: number, keys: DragKeys | undefined): LandingFrame {
  s.lastKeys = keys;
  const at = takeSample(c, s, raw, t);
  const { p } = at;
  const shift = c.modifiers.on && isHeld(keys, c.modifiers.floatKey);
  // A float lift: within `lift` of the press no lane takes the pointer (the frame is judged as if the regions had no lanes:
  // blocked and refused places as on any frame), until the pointer first lies farther than `lift`; once left it is never
  // re-entered, so a slide back through the press point changes nothing (a held lane stays held).
  if (c.floatLift && s.liftAt && Math.hypot(p.x - s.liftAt.x, p.y - s.liftAt.y) > c.liftZone) s.floatLeft = true;
  const floatZone = c.floatLift && !s.floatLeft && !!s.liftAt;
  const regions = floatZone ? { ...s.base, lanes: [] } : s.base;
  countPaths(c, s, regions, at);
  const { region, pending } = choose(c, s, regions, at);
  // (A zone frame inside a real lane leaves `previous` as it was: the zone's lane-less verdict is not carried past it.)
  const zoneInLane = floatZone && s.base.lanes.some((l) => inLane(l, p));
  if (!zoneInLane) {
    s.previous = region;
    // What it was on the way in, refused: set only by a refused frame outside every lane (a refused rect within a lane's
    // band is the lane's), held through lanes not entered, ended by a lane entered or held, open space, or nowhere.
    const inLanes = regions.lanes.some((l) => inLane(l, p));
    s.wayInRefused = s.laneId || region === "open" ? false : inLanes ? s.wayInRefused : region === "refused";
  }
  s.lastPending = pending;
  return (s.frame = frameOf(c, s, p, region, pending, shift));
}

/** The frame the state makes, with the held place a release lands now and where it lands (the geometry's word). */
function frameOf(c: LandingConfig, s: LandingState, p: Point, region: LandingRegion, pending: string | null, shift: boolean): LandingFrame {
  const shown: LandingRegion = shift && (region === "lane" || region === "open") ? "open" : region;
  const lane = laneIn(s.base, s.laneId);
  const spot = spotIn(lane ? heldLaneOf(s, lane, s.spotId) : undefined, s.spotId);
  s.landedOn = shown === "lane" && spot ? spot : null;
  // (A sliding spot's landing follows the hand.)
  const at: LandingHeld | null = shown === "lane" ? (spot && s.laneId ? { kind: "spot", lane: s.laneId, spot: spot.id, point: p } : null) : shown === "open" ? { kind: "float", point: p } : null;
  const landing = at ? s.landingOf(at) : null;
  const held = at && (at.kind === "spot" || landing) ? at : null;
  const waiting = shown === "lane" ? null : pending;
  return {
    region: shown,
    lane: s.laneId,
    spot: shown === "lane" ? s.spotId : null,
    held,
    landing,
    room: shown === "lane" && !!spot,
    guides: guidesFor(c, s, p, shown, shift, waiting, held),
    shift,
    ...(waiting ? { pending: waiting } : {}),
  };
}

/** What a release lands: the last frame's held place, `home` where it lies at the item's own. */
function releaseOf(c: LandingConfig, s: LandingState): LandingRelease {
  const { held, region, landing } = s.frame;
  if (held?.kind === "spot" && region === "lane") {
    // Home only at the item's own place: its own spot, landing where it lies (a sliding spot anywhere else on its stretch
    // moves it).
    const own = !!c.home && c.home.spot === held.spot && c.home.lane === held.lane;
    const at = s.landedOn?.landing;
    const home = own && !!at && !!landing && Math.max(Math.abs(landing.x - at.x), Math.abs(landing.y - at.y), Math.abs(landing.width - at.width), Math.abs(landing.height - at.height)) < 1e-6;
    return { kind: "spot", lane: held.lane, spot: held.spot, point: held.point, home };
  }
  if (held?.kind === "float" && region === "open" && landing) return { kind: "float", point: held.point };
  return null;
}

/**
 * The landing model: where a docking drag's item lands, as a held place rather than a per-frame guess. A host gives it the
 * drag's geometry (`@n-uf/docking`'s `dockDrag(...)` fits `LandingGeometry` as it is) and each pointer sample; it says the
 * region the pointer is in, the lane and spot held, the held place a release lands (`frame.held`), where the item lands,
 * whether the room is open, and which lanes' place guides show. It picks held places and does no layout: every rect of a
 * held place comes from the geometry. Every change comes from where the pointer is and how it moved (margins, a path
 * length, a step size): the model has no waits of its own.
 *
 * Call `update` per pointer sample, per animation frame, or both, with times that never go back, and once more `rest` ms
 * or later after the pointer stops. The rules, and the host's part in full: docs/motion.md, "The landing model".
 */
export function createLandingModel(options: LandingOptions): LandingModel {
  const c = landingConfig(options);
  const s = landingState(options, c);
  return {
    update: (point, time, keys) => update(c, s, point, time, keys),
    release(point: Point, time: number, keys?: DragKeys): LandingRelease {
      const { last } = s;
      // The last update's sample is the release's: a point that differs from it is one more sample first. That sample is
      // no frame: `handGap` ms or more after the last one, the time between counts nothing (a slow page docks late, on
      // the next frame it draws, never on a rest no frame drew).
      if (!last || last.raw.x !== point.x || last.raw.y !== point.y) {
        s.unseen = !!last && time - last.t >= c.handGap;
        try {
          update(c, s, point, time, keys ?? s.lastKeys);
        } finally {
          s.unseen = false;
        }
      }
      return releaseOf(c, s);
    },
    setGeometry(geometry: LandingGeometry): void {
      s.base = geometry.regions;
      s.landingOf = geometry.landingOf;
      s.spotsOf = geometry.spotsOf;
      s.spots.clear();
      const l = laneIn(s.base, s.laneId);
      if (s.laneId && !l) s.laneId = s.spotId = null;
      else if (l && s.spotId && !spotIn(l, s.spotId) && s.last) s.spotId = pick(l, alongOf(l, s.last.p))?.id ?? null;
    },
    hide(): void {
      s.laneId = s.spotId = null;
      s.approached = null;
      s.lastPending = null;
      s.wayInRefused = false;
      s.farHeld = false;
      s.flung = false;
      s.slowFrom = null;
      s.pathIn.clear();
      s.slide.clear();
      s.cameIn.clear();
      s.last = s.moved = null;
      s.lastStep = 0;
    },
    get frame(): LandingFrame {
      return s.frame;
    },
  };
}
