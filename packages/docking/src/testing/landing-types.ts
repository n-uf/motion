/**
 * The landing rows: the landing model's properties as conformance rows, played on any host that drags with a landing
 * model (`@n-uf/motion/drag`'s `createLandingModel` over `dockDrag()`). Docking never imports motion: the model comes in
 * as an input, the way the pick rule does (`createLandingHost({ landing: createLandingModel })`).
 *
 * A row is plain data: a state, the item dragged, a pointer path at a speed (its first point the press, on the item),
 * a rest at its end, and what must hold on every frame while the pointer moves, on the last frame, and in the layout
 * after the release. A host plays the path at its own frame rate (it must call the model once more after the pointer
 * stops, as every frame does) and reports each frame.
 *
 * Every row runs on every host that drags with a landing model.
 */
import type { Point, Rect } from "@n-uf/placement";
import type { DockGuideRef, DockHeld } from "../drag";
import type { DockLayout, DockState } from "../index";
import type { DockLaneOptions, DockRegions, DockSpot } from "../lanes";
import type { CaseRequires, LayoutExpect } from "./types";

export type LandingRegionName = "lane" | "open" | "refused" | "nowhere";

/** A landing model, as much of it as a host plays (`@n-uf/motion/drag`'s `createLandingModel` gives one). */
export interface LandingModelLike {
  update(
    point: Point,
    time: number,
    keys?: { readonly shift?: boolean },
  ): {
    readonly region: LandingRegionName;
    readonly lane: string | null;
    readonly spot: string | null;
    /** The held place a release lands now (`DockHeld`), or null. */
    readonly held: DockHeld | null;
    readonly landing: Rect | null;
    readonly room: boolean;
    /** The lanes whose guides show, each with the held place its guide stands for (`DockDrag.guides` draws them). */
    readonly guides: readonly DockGuideRef[];
    readonly pending?: string;
  };
  /** What a release at `point` and `time` lands (the last update's point: what its frame showed): a held place, or null. */
  release(point: Point, time: number): (DockHeld & { readonly home?: boolean }) | null;
}
/**
 * What makes a landing model: `createLandingModel`, as an input. It is handed the drag as it is (`{ ...drag, preview }`:
 * `regions`, `home`, `landingOf`, `spotsOf`) and the preview that names its guide level.
 */
export type LandingRule = (options: {
  readonly regions: DockRegions;
  readonly landingOf: (held: DockHeld) => Rect | null;
  readonly spotsOf: (spot: string) => readonly DockSpot[] | null;
  readonly home?: { readonly lane: string; readonly spot: string };
  readonly preview?: { readonly mode: "outline" | "placeholder" | "glide" | "snap"; readonly placeGuides?: "off" | "near" | "all" };
}) => LandingModelLike;

/** A place guide a frame shows: its lane, line, box or hatch, and where. */
export interface LandingCaseGuide {
  readonly id: string;
  readonly lane: string;
  readonly kind: "line" | "box" | "hatch";
  readonly rect: Rect;
}

/** One frame a host reports: the pointer, whether it is still moving along the path, and the model's answer. */
export interface LandingCaseFrame {
  readonly t: number;
  readonly point: Point;
  readonly moving: boolean;
  readonly region: LandingRegionName;
  readonly lane: string | null;
  readonly spot: string | null;
  readonly landing: Rect | null;
  readonly room: boolean;
  /** The place guides shown ("near"), when the host reports them. */
  readonly guides?: readonly LandingCaseGuide[];
  /** The lane the pointer is inside but hasn't entered yet (the landing model's `pending`), when the host reports it. */
  readonly pending?: string;
}

export interface LandingCase {
  /** Generic and stable. */
  readonly id: string;
  readonly title: string;
  readonly expect: string;
  readonly state: DockState;
  readonly item: string;
  /** The pointer path, stage px; the first point is the press on the item. */
  readonly path: readonly Point[];
  /** px/ms. */
  readonly speed: number;
  /** The pointer rests at the path's end this long before the release, ms. */
  readonly rest?: number;
  /** On every frame while the pointer moves. */
  readonly moving?: {
    /** The lane held on every frame (and never anything else). */
    readonly lane?: string;
    /** Lanes never held. */
    readonly notLanes?: readonly string[];
    /** DockRegions never shown. */
    readonly notRegions?: readonly LandingRegionName[];
    /** Whenever a lane is held, the landing lies within this many px of the pointer. */
    readonly trail?: number;
    /**
     * On the single frame before a hop (the next frame holds another spot of the same lane), this bound instead of
     * `trail`. Absent: `trail` on every frame.
     */
    readonly trailBeforeHop?: number;
    /**
     * The hand rule: whenever a lane holds, the landing is the nearest landing in its lane to the pointer (up to twice
     * the 6 px margin the model keeps past a boundary before it hops: the held landing may be that much farther than
     * the one it will hop to), and lies within `handBound` of the pointer: `max(48, g / 2 + 6)` px, the 48 being 56
     * on the frame before a hop, where `g` is the gap along the lane between the facing edges of the two adjacent
     * landings the pointer lies between. The spots are those `lanes()` gives for the row's state in the held spot's
     * layout (a sliding spot's landings span its range). Landings that overlap or touch the held one (no more than
     * half a pixel apart) are its place, not compared with it. In a lane `lanes()` doesn't give, the floor holds
     * (`handBound(0)`), and the issue names the lane.
     */
    readonly hand?: true;
    /**
     * The landing lies no further from the pointer, at worst, than when the same path is played at `slow` px/ms, plus
     * `by` px: a fast hand trails no more than a slow one does, plus what it may trail.
     */
    readonly trailOverSlow?: { readonly slow: number; readonly by: number };
    /** Places where no guide lies (nothing lands there): a guide touching one of these rects fails. */
    readonly noGuideIn?: readonly Rect[];
    /**
     * The Near guides' rule (`nearGuideIssues`): on every frame that shows a guide of lane L, one of these holds. (a) L
     * holds the pointer: a release lands in L, or, on L's own refused stretch, the frame's region is refused with L as
     * its lane. (b) L is pending (the frame's `pending`): a release floats or goes home. (c) The pointer is in open
     * space within `NEAR_REACH` of where L is hit (its `hits`): a release floats. So no Near guide ever shows over a refused place outside
     * L. A host that doesn't report guides isn't checked.
     */
    readonly nearGuides?: true;
    /**
     * The lane whose guides show changes between two lanes at most this many times along the path (frames that show no
     * guide are skipped): at a corner between two lanes the guides never flicker from one to the other.
     */
    readonly guideSwitches?: number;
  };
  /** On the last frame before the release. */
  readonly end?: { readonly region: LandingRegionName; readonly lane?: string | null; readonly spot?: string; /** The lane pending on the last frame (`null`: none). */ readonly pending?: string | null; /** Where the last frame's landing lies (any of x, y, width, height, within half a pixel). */ readonly landing?: Partial<Rect> };
  /** The layout after the release. */
  readonly layout?: LayoutExpect;
  /**
   * After the release the item lies where it lay at the press, in the host's own layout: on the same edge, among the
   * same items in the same order, at the same rect (within 0.5 px). Checked against the play's `before` (the host's
   * layout at the press), else the row's state as solved: a host whose geometry differs from the row's (its own gaps)
   * passes `before`, and no pixel value of the row's window is asserted.
   */
  readonly home?: true;
  readonly requires?: CaseRequires;
}

/** What a host reports for one row: its frames, the layout after the release and, optionally, the layout at the press. */
export interface LandingPlay {
  readonly frames: readonly LandingCaseFrame[];
  readonly layout: DockLayout;
  /** The host's layout at the press (what a row's `home` compares with). Absent: the row's state as solved. */
  readonly before?: DockLayout;
  /** The `stretchPositions` the host asked `lanes()` for (what a row's `hand` reads the spots with). Absent: the library's default. */
  readonly stretchPositions?: DockLaneOptions["stretchPositions"];
}

/** What a host gives the landing runner: one call plays a row's drag and reports its frames and the layout after. */
export interface LandingCaseHost {
  play(row: LandingCase): LandingPlay | Promise<LandingPlay>;
}

export interface LandingCaseResult {
  readonly id: string;
  readonly ok: boolean;
  readonly failures: readonly string[];
  /** Why the row didn't run, or null. */
  readonly skipped: string | null;
}
