/**
 * What a landing model knows between two samples, as one record (`LandingState`), and what never changes during its drag
 * (`LandingConfig`). Each step of `update` is a function of the two and the sample (./sample, ./choose, ./guides).
 */
import type { Point } from "../../shapes";
import { createHandSpeed, HAND_SPEED, type HandSpeed } from "../kinematics";
import type { DragKeys } from "../intent";
import { DRAG_PREVIEW_DEFAULT, guidesOf, type PlaceGuides } from "../preview";
import type { LandingRegion } from "../region";
import {
  LANDING_APPROACH,
  LANDING_GATES,
  LANDING_MARGINS,
  LANDING_MODIFIERS,
  LANE_SHARE,
  type LandingApproach,
  type LandingFrame,
  type LandingGates,
  type LandingGeometry,
  type LandingLane,
  type LandingMargins,
  type LandingModifiers,
  type LandingOptions,
  type LandingRegions,
  type LandingSpot,
} from "./types";

/** The drag's settings, read once from its options. */
export interface LandingConfig {
  readonly margins: LandingMargins;
  readonly gates: LandingGates;
  readonly approach: LandingApproach;
  readonly modifiers: LandingModifiers;
  /** `margins.laneShare`, or the default where it isn't a positive number. */
  readonly laneShare: number;
  /** `margins.lift`, or its default. */
  readonly liftZone: number;
  readonly guides: PlaceGuides;
  /** The item's own place at the lift. */
  readonly home: LandingOptions["home"];
  /** The lift is a float's: no `home` option and no spot marked home in the lanes at the lift (a docked item has one). */
  readonly floatLift: boolean;
  /** A gap between two samples this long is a rest or a lost stretch, ms: the smaller of the hand's own and `pause`. */
  readonly handGap: number;
}

export interface LandingState {
  /** The geometry as the host last gave it, and its `spotsOf` answers until it changes. */
  base: LandingRegions;
  landingOf: LandingGeometry["landingOf"];
  spotsOf: LandingGeometry["spotsOf"];
  readonly spots: Map<string, readonly LandingSpot[] | null>;

  /** The lane and the spot held. */
  laneId: string | null;
  spotId: string | null;
  /** Whether the pointer is past the held lane's corner hold, where it keeps no spot (sticky, as the lift zone is). */
  farHeld: boolean;

  last: { readonly p: Point; readonly raw: Point; readonly t: number } | null;
  /** The last point that differed from the one before, and the step then. */
  moved: { readonly raw: Point; readonly t: number } | null;
  lastStep: number;
  /** The hand's speed: the one estimate every gate that asks "fast or slow" reads. */
  readonly hand: HandSpeed;
  /**
   * The hand read faster than `gates.slideSpeed` (a fling), and hasn't settled since: until it has read slow (at most
   * `gates.stepSpeed`, or resting) for `pause` ms from `slowFrom`, no lane is entered by a slow-step gate (still,
   * over-refused).
   */
  flung: boolean;
  slowFrom: number | null;
  /**
   * The sample being taken is the release's own, `handGap` ms or more after the last frame: no frame drew the time
   * between, so it counts none of it (its step is unknown, and it adds nothing to a slide).
   */
  unseen: boolean;
  /** The keys the last `update` had: a release at a new point samples with them unless it names its own. */
  lastKeys: DragKeys | undefined;

  /** Where the item was lifted (`lift`, else the first point), fixed for the drag: back there, no owning lane takes it. */
  liftAt: Point | null;
  /** Whether the pointer is held in the lift zone. */
  nearLift: boolean;
  /** Whether a float lift has left its lift zone: once, for good. */
  floatLeft: boolean;

  /** Path inside each lane since the pointer last entered its rect. */
  readonly pathIn: Map<string, number>;
  /** The path along and across each lane at any speed since the pointer entered it (a touching lane's takeover). */
  readonly slide: Map<string, { readonly along: number; readonly across: number }>;
  /** The owning lanes the pointer has been outside since the lift: only those may take it (it came into them). */
  readonly cameIn: Set<string>;

  /** The lane the Near rule keeps approached. */
  approached: string | null;
  /** The lane pending on the last frame: it stays pending while the pointer stays inside it. */
  lastPending: string | null;
  previous: LandingRegion;
  /**
   * What the pointer was on the way in is refused: set by a frame outside every lane that is refused, held while the
   * pointer stays inside lanes it hasn't entered, and ended by a lane entered or held, open space, or nowhere. Refusal
   * holds no lane shut: while it is set and the pointer is inside exactly one lane, holding none, the first slow step
   * that ends there enters that lane.
   */
  wayInRefused: boolean;

  frame: LandingFrame;
  /** The spot the last frame lands on, as its lane lists it, or null. */
  landedOn: LandingSpot | null;
}

export function landingConfig(options: LandingOptions): LandingConfig {
  const margins = { ...LANDING_MARGINS, ...options.margins };
  const gates = { ...LANDING_GATES, ...options.gates };
  return {
    margins,
    gates,
    approach: { ...LANDING_APPROACH, ...options.approach },
    modifiers: { ...LANDING_MODIFIERS, ...options.modifiers },
    // A share that isn't a positive number (zero, negative, NaN, an explicit undefined over the default) is the default.
    laneShare: typeof margins.laneShare === "number" && margins.laneShare > 0 ? margins.laneShare : LANE_SHARE,
    liftZone: margins.lift ?? 16,
    guides: guidesOf(options.preview ?? DRAG_PREVIEW_DEFAULT),
    home: options.home,
    floatLift: !options.home && !options.regions.lanes.some((l) => l.spots.some((s) => s.home)),
    handGap: Math.min(HAND_SPEED.gap, gates.pause),
  };
}

/** The state at the lift: in the item's own lane, its room open, or (no `home`) in open space. */
export function landingState(options: LandingOptions, c: LandingConfig): LandingState {
  const laneId = options.home?.lane ?? null;
  const spotId = options.home?.spot ?? null;
  const previous: LandingRegion = laneId ? "lane" : "open";
  return {
    base: options.regions,
    landingOf: options.landingOf,
    spotsOf: options.spotsOf,
    spots: new Map(),
    laneId,
    spotId,
    farHeld: false,
    last: null,
    moved: null,
    lastStep: 0,
    hand: createHandSpeed({ gap: c.handGap, still: Math.min(HAND_SPEED.still, c.gates.rest) }),
    flung: false,
    slowFrom: null,
    unseen: false,
    lastKeys: undefined,
    liftAt: options.lift ?? null,
    nearLift: true,
    floatLeft: false,
    pathIn: new Map(),
    slide: new Map(),
    cameIn: new Set(),
    approached: null,
    lastPending: null,
    previous,
    wayInRefused: false,
    frame: { region: previous, lane: laneId, spot: spotId, held: null, landing: null, room: !!spotId, guides: [], shift: false },
    landedOn: null,
  };
}

/**
 * `lane` with `spot` held: its stretches in that spot's own layout (`spotsOf`, asked once per spot until the geometry
 * changes), else as seen.
 */
export function heldLaneOf(s: LandingState, lane: LandingLane, spot: string | null): LandingLane {
  if (!spot || !s.spotsOf) return lane;
  if (!s.spots.has(spot)) s.spots.set(spot, s.spotsOf(spot));
  const spots = s.spots.get(spot);
  return spots ? { ...lane, spots } : lane;
}
