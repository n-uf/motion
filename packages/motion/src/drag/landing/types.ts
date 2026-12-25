/**
 * The landing model's public types and defaults: its regions, margins, gates, geometry, options, frame and release.
 * The rules that read them are in docs/motion.md, "The landing model".
 */
import type { Point, Rect } from "../../shapes";
import { DRAG_DEFAULTS, type DragKeys, type DragModifiers } from "../intent";
import type { DragPreview, PreviewMode } from "../preview";
import type { LandingRegion } from "../region";

/** A place a drop in a lane lands: its stretch of the lane and its listed landing rect. Ids are stable across solves. */
export interface LandingSpot {
  readonly id: string;
  readonly along: readonly [number, number];
  /** Its landing as listed (a sliding spot's at rest): what `home` compares with. Where it lands now is `landingOf`. */
  readonly landing: Rect;
  /**
   * Where its drop draws every other item, as a key: a change between two spots with the same key moves only the held
   * item. Absent: every change to or from it counts as moving others.
   */
  readonly others?: string;
  /** The held item's own place at the lift (a docked item's; docking marks it): a lift with no spot marked home is a float's. */
  readonly home?: boolean;
}
export interface LandingLane {
  readonly id: string;
  readonly rect: Rect;
  /** Where the lane is hit: rects inside `rect` that do not overlap. Absent or empty: its `rect`. */
  readonly hits?: readonly Rect[];
  readonly axis: "x" | "y";
  readonly spots: readonly LandingSpot[];
  readonly refused: readonly { readonly along: readonly [number, number] }[];
  /**
   * Its rect is its own (a rail drop strip at the window's side): inside it, once its gate passes, it takes the pointer
   * from any lane it overlaps, a held one too. Absent: where lanes overlap, the deeper one wins.
   */
  readonly owns?: boolean;
}
/** A drag's regions (`lanes()` gives them). */
export interface LandingRegions {
  readonly lanes: readonly LandingLane[];
  readonly refused: readonly Rect[];
  readonly content: Rect;
  readonly blocked: readonly Rect[];
  readonly stage: Rect;
}

/** One lane a frame shows place guides for, with the held place its guide stands for (`LandingFrame.guides`). */
export interface LandingGuideRef {
  readonly lane: string;
  readonly held: LandingHeld | null;
}

export interface LandingMargins {
  /**
   * Past a held lane's hit area (its nearest hit rect) before it lets go, px: at most, since into a lane that touches the held one it is at most
   * `laneShare` of that lane's thickness, and so it is into a blocked or refused rect that touches it (no touching lane
   * there; the rect's thickness the way the pointer reaches into it: across a bar beside the held lane, along a rect past
   * its end).
   */
  readonly exit: number;
  /** Past a spot boundary before the spot changes, px. */
  readonly spot: number;
  /** Past the stage that still counts as on its edge, px; beyond, nowhere. */
  readonly edge: number;
  /**
   * Around the lift point, px (16, as the drag intent's `liftZone`): an owning lane never takes the pointer there, so
   * away and back to where the item was lifted is home.
   */
  readonly lift?: number;
  /**
   * The share of a lane's thickness (its rect's extent across its axis) that any distance reaching into it may take, at
   * most: the held lane's `exit` into a lane that touches it (or into a blocked or refused rect that touches it), and the
   * gates' `depth` (default a third). The first third
   * of a lane still belongs to the lane you came from; from there on a still pointer is in the new lane. A share that
   * isn't a positive number takes the default. The drag intent's `bandShare` and placement's tiling-hit cap are the
   * same kind of rule, each over its own model's distances.
   */
  readonly laneShare?: number;
}
export interface LandingGates {
  /** Pointer path inside a lane that enters it, px. */
  readonly path: number;
  /** Depth inside a lane where a still step enters it, px: at most `margins.laneShare` of the lane's thickness. */
  readonly depth: number;
  /** The speed of a still step, at most, px/ms. */
  readonly stillSpeed: number;
  /**
   * The fastest step that changes the spot along a lane where the change reflows the window, px/ms; it also bounds the
   * steps the path gate counts (a fast crossing never enters).
   */
  readonly stepSpeed: number;
  /** How far the held landing may trail the pointer before a fast reflowing change is taken anyway, px. */
  readonly trail: number;
  /**
   * The time a pointer has to stay put before it counts as still, ms, where its last step was already slow (at most
   * `stepSpeed`) or it is on the stage's edge (a fling there is taken at once); repeated points before it aren't still.
   */
  readonly rest: number;
  /**
   * The time a pointer that last moved fast has to stay put before it counts as still, ms: longer than sample gaps. Also
   * the settle window after a fling (a step above `slideSpeed`): no lane is entered by a slow-step gate (still,
   * over-refused) until the hand has been slow, or resting, this long.
   */
  readonly pause: number;
  /**
   * The fastest step at which a slide along a lane touching the held one takes it, px/ms (default 2). Above it a fling
   * is no entry; the lane's own gate (the slow path, or a rest past `pause`) still enters it.
   */
  readonly slideSpeed: number;
}
/**
 * The approach for near guides, with the pointer in open space: the nearest lane within `reach`, kept until another is
 * `nearer` closer or past `keep` (read as at least `reach`: a kept lane is never shown past it). The guide shows only
 * within `reach` of the lane, so by default only where the pointer can enter it.
 */
export interface LandingApproach {
  /**
   * How near a lane's hit area (its nearest hit rect) the pointer is in open space for the lane's guides to show, px (default 12: the entry
   * margin). A lane is acquired within `max(reach - margins.spot, reach / 2)` and kept until `reach` (or `keep`), so
   * at the edge the guide never blinks.
   */
  readonly reach: number;
  /** How far a kept lane stays the approached one, px (default 12). Below `reach` it is `reach`. */
  readonly keep: number;
  /** How much nearer another lane has to be to take over from the kept one, px (default 16). */
  readonly nearer: number;
}

/** The default `laneShare`: a third of a lane's thickness. */
export const LANE_SHARE = 1 / 3;
/** The margins: 12 px exit, 6 px spot, 48 px edge, 16 px lift; a distance into a lane at most a third of its thickness. */
export const LANDING_MARGINS: LandingMargins = { exit: 12, spot: 6, edge: 48, lift: 16, laneShare: LANE_SHARE };
/** A touch: wider margins, the finger's jitter. */
export const LANDING_TOUCH_MARGINS: LandingMargins = { exit: 16, spot: 8, edge: 48, lift: 16, laneShare: LANE_SHARE };

/**
 * The gates: 40 px of path, 8 px deep, a still step at most 0.1875 px/ms, a reflowing one at most 0.375 px/ms, a slide
 * into a touching lane at most 2 px/ms.
 */
export const LANDING_GATES: LandingGates = { path: 40, depth: 8, stillSpeed: 0.1875, stepSpeed: 0.375, trail: 40, rest: 22, pause: 60, slideSpeed: 2 };
export const LANDING_APPROACH: LandingApproach = { reach: LANDING_MARGINS.exit, keep: LANDING_MARGINS.exit, nearer: 16 };

/**
 * The keys the landing model reads: the drag intent's {@link DragModifiers} less the arm key (the model has no
 * spring-loaded targets). While `floatKey` is held a lane or open space is open space and the guides hide; `on: false`
 * turns the key off. A host hands the model the same `modifiers` as its drag intent's tuning.
 */
export type LandingModifiers = Pick<DragModifiers, "on" | "floatKey">;
/** The default keys: the drag intent's (`DRAG_DEFAULTS.modifiers`), Shift floats. */
export const LANDING_MODIFIERS: LandingModifiers = { on: DRAG_DEFAULTS.modifiers.on, floatKey: DRAG_DEFAULTS.modifiers.floatKey };

/**
 * A held place of the drag: where a release now lands. A spot of a lane with the pointer (a sliding spot lands where the hand
 * holds it: the geometry says where), or the float at the pointer. A frame with none is at rest (it lands nowhere).
 */
export type LandingHeld =
  | { readonly kind: "spot"; readonly lane: string; readonly spot: string; readonly point: Point }
  | { readonly kind: "float"; readonly point: Point };

/**
 * The drag's geometry, from the host's docking layer (`@n-uf/docking`'s `dockDrag(...)` fits it as it is): the regions
 * for hit-testing, as seen, and the one rect the model reads of a held place.
 */
export interface LandingGeometry {
  /** Hit-testing: the lanes (hit rects, spots' stretches, refused stretches), refused places, content, blocked, stage. */
  readonly regions: LandingRegions;
  /**
   * Where the item lands in a held place (its rect in that held place's layout), or null where it lands nowhere (a float
   * where the item doesn't float). The frame's landing, and the trail gate's: the model does no geometry of its own.
   */
  readonly landingOf: (held: LandingHeld) => Rect | null;
  /**
   * A spot's lane with its stretches cut in that spot's own layout (a panel column by halves of what it draws), or null:
   * the stretches along a held lane, and the fixed-point check. Absent: the stretches as seen. Asked once per spot until
   * the geometry changes.
   */
  readonly spotsOf?: (spot: string) => readonly LandingSpot[] | null;
}

export interface LandingOptions extends LandingGeometry {
  /** The item's own place at the lift: its lane and spot (the drag starts there, the room open). */
  readonly home?: { readonly lane: string; readonly spot: string };
  /** Where the item was lifted (the press), in the regions' space; default the first point `update` gets. */
  readonly lift?: Point;
  readonly margins?: Partial<LandingMargins>;
  readonly gates?: Partial<LandingGates>;
  readonly approach?: Partial<LandingApproach>;
  /**
   * The keys that win over the lanes (see {@link LandingModifiers}): the same `modifiers` shape as the drag intent's
   * tuning, the float key only. Default Shift floats ({@link LANDING_MODIFIERS}).
   */
  readonly modifiers?: Partial<LandingModifiers>;
  /**
   * The drag's preview, the one `previewPlan` reads: its guide level (`placeGuides`, else the mode's default,
   * `PLACE_GUIDES_DEFAULT`) is how many lanes' guides the frame names. A mode alone is `{ mode }`. Default
   * `DRAG_PREVIEW_DEFAULT` (Glide: none). The guide level has no other home: a host passes the preview here and to
   * `previewPlan`.
   */
  readonly preview?: DragPreview | PreviewMode;
}

export interface LandingFrame {
  readonly region: LandingRegion;
  /** The lane held (also over its refused stretch), or null. */
  readonly lane: string | null;
  /** The spot held, or null. */
  readonly spot: string | null;
  /** The held place a release now lands (the screen's: what the host draws), or null at rest. */
  readonly held: LandingHeld | null;
  /** Where a release now lands: `landingOf(held)`; null where it lands nowhere (the item goes home). */
  readonly landing: Rect | null;
  /** The room is open: a spot is held in a lane, the float key not held. */
  readonly room: boolean;
  /**
   * The lanes whose place guides show, each with the held place its guide stands for: the frame's `held` (the screen), or,
   * for the Near lane before entry (pending or approached), the held place the pointer would land there (the spot it picks
   * along it). The host's geometry draws them (`@n-uf/docking`'s `guides(frame)`).
   */
  readonly guides: readonly LandingGuideRef[];
  /** The float key (`modifiers.floatKey`, Shift by default) held: the region is open space wherever it was a lane or open space. */
  readonly shift: boolean;
  /**
   * The lane the pointer is inside but hasn't entered (its gate not passed yet: a fast pass, or the moment before a slow
   * step), else absent. A host shows no "Can't go here" while it is set: the place under the pointer is a lane's, not a
   * refused one. Where what it was on the way in is refused, a release lands nowhere; that lasts only until the first
   * slow step inside exactly one lane. Past a held lane's corner hold, too: the lane kept, no spot, a release goes home.
   */
  readonly pending?: string;
}

/**
 * What a release lands: the last frame's held place (a spot with the pointer, `home` when it lands at the item's own place;
 * the float at the pointer), or nothing. The host commits that held place's layout (`@n-uf/docking`'s `after(release)`).
 */
export type LandingRelease =
  | { readonly kind: "spot"; readonly lane: string; readonly spot: string; readonly point: Point; readonly home: boolean }
  | { readonly kind: "float"; readonly point: Point }
  | null;

export interface LandingModel {
  update(point: Point, time: number, keys?: DragKeys): LandingFrame;
  /**
   * What a release at `point` and `time` lands: the same answer as the last frame's `landing`. A point that differs
   * from the last `update`'s is that update's sample first (with `keys`, else the last keys), so a last jump counts.
   * That sample is no frame: `min(40, gates.pause)` ms or more after the last `update` it counts none of the time
   * between (its step is unknown, and it adds nothing to a slide), so a rest no frame drew counts for nothing: a slow
   * page docks late, never falsely. Call it with the pointer-up point and time, with no `update` of your own first.
   */
  release(point: Point, time: number, keys?: DragKeys): LandingRelease;
  /**
   * The geometry changed (a resize, a store change, a scroll): the new state's regions and readers, whole. Spots map by
   * id; a lost one goes to its lane's nearest.
   */
  setGeometry(geometry: LandingGeometry): void;
  /** The view moved under the pointer: the gates start again, the lane is let go. */
  hide(): void;
  readonly frame: LandingFrame;
}
