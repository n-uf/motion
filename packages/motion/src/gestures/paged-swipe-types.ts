import type { TimerSource } from "../clock";
import { RELEASE_RULE, type ReleaseSample } from "./release-velocity";
import type { ModifierKey, Modifiers } from "./types";

/** Which side of the current page a swipe heads to. */
export type SwipeSide = "prev" | "next";

/** Which input drives a paged swipe. */
export type SwipeInput = "touch" | "wheel" | "mouse";

/** Tunables of the paged swipe. */
export interface PagedSwipeConfig {
  /** Fallback px of travel before an armed swipe tracks when `thresholds[input]` is unset. Default 24. */
  readonly threshold: number;
  /**
   * Optional per-input start thresholds (px), overriding `threshold` for that input. Omitted `"touch"` and `"wheel"`
   * fall back to `threshold`; omitted `"mouse"` defaults to `Math.min(threshold, 8)`. Non-finite values fall back;
   * negative values clamp to 0.
   */
  readonly thresholds?: Partial<Record<SwipeInput, number>>;
  /** The share of the page size that commits at the end. Default 0.35. */
  readonly commitFraction: number;
  /** px/ms: a peak speed towards the target that commits at the end. Default 0.6. */
  readonly commitVelocity: number;
  /** ms without a wheel sample that ends a wheel run. Default 120. */
  readonly idle: number;
  /** ms after a commit during which wheel samples are swallowed (momentum). Default 350. */
  readonly lockout: number;
  /** Past the last page comes the first, and back. Default false. */
  readonly wrap: boolean;
  /** The page size in px when no sample or context gives one. Default 800. */
  readonly size: number;
  /** A modifier the wheel needs held to swipe (`null`: none). Touch never needs one. Default null. */
  readonly modifier: ModifierKey | null;
  /** The swipe's direction: `"x"` (the default) or `"y"`. */
  readonly along: "x" | "y";
  /** ms: a finger resting this long before it lifts ends without a flick (its peak speed doesn't count). Default 100. */
  readonly flickRest?: number;
  /** A finger may track towards a side with no page, never committing there (for a rubber band). Default false. */
  readonly band?: boolean;
  /**
   * ms: the release velocity reads the newest 64 samples within the swipe's last `releaseWindow` ms (see
   * {@link releaseVelocity}). Default 50. A value that is not a number above 0 means the default; above 1000 (Infinity
   * too) it is 1000.
   */
  readonly releaseWindow?: number;
}

export const FLICK_REST_DEFAULT = 100;

/** Defaults of {@link PagedSwipeConfig}. */
export const PAGED_SWIPE_DEFAULTS: PagedSwipeConfig = {
  threshold: 24,
  commitFraction: 0.35,
  commitVelocity: 0.6,
  idle: 120,
  lockout: 350,
  wrap: false,
  size: 800,
  modifier: null,
  along: "x",
  flickRest: FLICK_REST_DEFAULT,
  band: false,
  releaseWindow: RELEASE_RULE.lookback,
};

/** What the host knows about the pages now. */
export interface PagedSwipeContext {
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  /** The page size in px, or null (the config's). */
  readonly size: number | null;
  /** Something else owns the pointer (a drag): nothing arms, and a swipe in progress gives way. */
  readonly blocked: boolean;
  /** When something last `scrolled` (ms), or null (the default): a finger that goes down within `idle` of it never arms. */
  readonly scrolledAt?: number | null;
}

/** The context before the host has said anything. */
export const PAGED_SWIPE_EMPTY_CONTEXT: PagedSwipeContext = { hasPrev: false, hasNext: false, size: null, blocked: false, scrolledAt: null };

/** What every phase of a {@link PagedSwipeState} carries. */
export interface PagedSwipeBase {
  readonly context: PagedSwipeContext;
  /** −1 to 1; negative towards `prev`. */
  readonly progress: number;
  readonly target: SwipeSide | null;
}

/** The paged swipe's state. Every phase has a way back to `idle`. */
export type PagedSwipeState =
  | (PagedSwipeBase & {
      readonly phase: "idle";
      /** The last wheel sample of the current run (null: none, or the run went idle). */
      readonly lastWheel: number | null;
      /** This wheel run broke the arming rules (or committed): it cannot arm until the wheel is idle `idle`. */
      readonly claimed: boolean;
    })
  | (PagedSwipeBase & {
      readonly phase: "armed";
      readonly input: SwipeInput;
      /** Where the pointer went down (`touch` or `mouse`). */
      readonly origin: { readonly x: number; readonly y: number };
      /** Travel along the swipe and across it so far. */
      readonly travel: number;
      readonly cross: number;
      readonly last: number;
    })
  | (PagedSwipeBase & {
      readonly phase: "tracking";
      readonly input: SwipeInput;
      readonly origin: { readonly x: number; readonly y: number };
      readonly travel: number;
      readonly last: number;
      /** The highest speed (px/ms) towards the current target. */
      readonly peak: number;
      /** The context the swipe armed with: its pages and size hold until it ends (a `context` meanwhile waits). */
      readonly held: PagedSwipeContext;
      /**
       * The tracked samples the release velocity will read, oldest first: the newest 64 within the last
       * `releaseWindow` ms (the newest is the one that set `last` and `travel`, unless it was the same sample as the one
       * before). The reducer always sets it; it is optional only so that a state written by hand still compiles (one
       * without it counts `{ last, travel }` as its first sample).
       */
      readonly samples?: ReadonlyArray<ReleaseSample>;
    })
  | (PagedSwipeBase & {
      readonly phase: "settling";
      readonly input: SwipeInput;
      readonly outcome: "commit" | "cancel";
      readonly ended: number;
      readonly lastWheel: number;
      /**
       * px per ms, like `peak` and `commitVelocity`, signed like `travel` (positive towards `next`): how fast the swipe
       * moved when it ended, {@link releaseVelocity} on `samples` at `ended`; 0 when it gave way. A value's velocity is
       * per second: for a page drawn at `-travel`, `set(target, { velocity: -releaseVelocity * 1000 })`. The reducer
       * always sets it; it is optional only so that a state written by hand still compiles.
       */
      readonly releaseVelocity?: number;
      /** The samples it was read from (empty when the swipe gave way). Always set by the reducer, like `releaseVelocity`. */
      readonly samples?: ReadonlyArray<ReleaseSample>;
    })
  | (PagedSwipeBase & { readonly phase: "lockout"; readonly until: number; readonly lastWheel: number });

/** Events of the paged swipe. `t` is the clock time in ms. */
export type PagedSwipeInput =
  | {
      readonly type: "wheel";
      readonly dx: number;
      readonly dy: number;
      readonly t: number;
      readonly modifiers: Modifiers;
      /** Something under the pointer can still scroll that way: no arming. */
      readonly canScrollFurther?: boolean;
      readonly size?: number;
    }
  /** A finger went down; `claimed`: the start belongs to someone else, and this touch never arms. */
  | { readonly type: "touch-start"; readonly x: number; readonly y: number; readonly t: number; readonly size?: number; readonly claimed?: boolean }
  | { readonly type: "touch-move"; readonly x: number; readonly y: number; readonly t: number; readonly canScrollFurther?: boolean; readonly size?: number }
  | { readonly type: "touch-end"; readonly t: number }
  /** A pointer drag went down; `claimed`: content keeps its gestures (`data-swipe-keep`), never arms. */
  | { readonly type: "mouse-start"; readonly x: number; readonly y: number; readonly t: number; readonly size?: number; readonly claimed?: boolean }
  | { readonly type: "mouse-move"; readonly x: number; readonly y: number; readonly t: number; readonly canScrollFurther?: boolean; readonly size?: number }
  | { readonly type: "mouse-end"; readonly t: number }
  | { readonly type: "tick"; readonly t: number }
  | { readonly type: "settled" }
  | { readonly type: "cancel" }
  | { readonly type: "block"; readonly on: boolean }
  /** Something under the swipe scrolled (any axis): a finger's swipe in progress gives way, and none arms for `idle`. */
  | { readonly type: "scrolled"; readonly t: number }
  | { readonly type: "context"; readonly hasPrev: boolean; readonly hasNext: boolean; readonly size?: number };

/** The idle state with no context. */
export const PAGED_SWIPE_IDLE: PagedSwipeState = {
  phase: "idle",
  context: PAGED_SWIPE_EMPTY_CONTEXT,
  progress: 0,
  target: null,
  lastWheel: null,
  claimed: false,
};

/** Options of {@link createPagedSwipe}. */
export interface PagedSwipeOptions {
  readonly clock: TimerSource;
  readonly config?: Partial<PagedSwipeConfig>;
}
