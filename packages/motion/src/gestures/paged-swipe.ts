import type { TimerSource } from "../clock";
import { createMachine, type Deadline, type Machine } from "./machine";
import { isHeld } from "./modifiers";
import { addReleaseSample, RELEASE_RULE, releaseVelocity, releaseWindowOf, type ReleaseSample } from "./release-velocity";
import type { ModifierKey, Modifiers } from "./types";

/**
 * A paged swipe: a trackpad's two-finger scroll or a finger swipes from one page to the previous or the next, the
 * pages following it, and commits or snaps back when it ends.
 *
 * ```text
 * idle ──wheel / touch-move (arming rules pass)──► armed ──travel ≥ threshold──► tracking
 *   ▲                                               │                                │
 *   │                                   rule breach / idle / end                 gesture end
 *   │                                               ▼                                ▼
 *   └──────── lockout elapsed ◄── lockout ◄── settled (commit) ◄───────────── settling
 *   └──────────────────────────────────────── settled (cancel) ◄───────────────────┤
 *   └──────────────────────────────────────── cancel (transition stopped) ◄────────┘
 * ```
 *
 * - **Arming:** nothing else owns the pointer (`blocked`), the movement runs mostly along the swipe (more than twice
 *   the cross movement), no Ctrl (a pinch), the configured modifier is held, nothing under the pointer can still
 *   scroll that way (`canScrollFurther`), and there is a page on that side (or `wrap`). A wheel run that breaks a
 *   rule belongs to scrolling until the wheel has been idle `idle`.
 * - **Tracking:** `progress` is the travel over the page size, −1 to 1, held at 0 towards a side with no page.
 * - **Ending:** a touch ends when the finger lifts, a wheel run after `idle` without samples. It commits when
 *   `|progress| ≥ commitFraction`, or the peak speed towards the target reached `commitVelocity` (the peak starts
 *   over when the travel crosses zero, so a fast fling out and a pull back does not commit the way back).
 * - **Settling** lasts as long as the host's page transition; the host sends `settled` when it is done (or `cancel`
 *   when it stops the transition). After a commit, `lockout` swallows the trackpad's momentum for `lockout`, and the
 *   run stays claimed after it. A cancel never skips a lockout: a committing settle that is cancelled goes to it too,
 *   so momentum can't commit twice.
 * - **A finger:** a start that is `claimed` (it belongs to someone else: the system's screen edge, content that keeps
 *   its gestures) never arms until the finger lifts. Something that `scrolled` while a finger swipes takes the swipe
 *   (it commits nothing), and a finger that goes down before nothing has scrolled for `idle` never arms: a flick that
 *   ran a scroll to its end doesn't page on the next flick. A finger that rested `flickRest` before lifting isn't flicking. With `band`, a
 *   finger also tracks towards a side with no page (progress 0, never a commit), so the host can draw a rubber band
 *   from `travel` ({@link rubberBand}).
 * - **The release velocity.** Every tracked sample is recorded in `samples`, and `settling` carries `releaseVelocity`:
 *   {@link releaseVelocity} on those samples at `ended`, with `releaseWindow` as its window and `flickRest` as its rest
 *   (a wheel run's too: it ends `idle` after its last sample, so with the default timings it ends at 0). A swipe that
 *   gives way (`block`, `scrolled`, `cancel` while tracking) carries 0 and no samples: those events carry no time to
 *   judge a rest by, and the pointer is no longer the swipe's.
 *
 * Pure and timer-free: {@link pagedSwipeDeadline} says when the next `tick` is due ({@link createPagedSwipe} arms it).
 * Signs: a wheel delta > 0 along the swipe heads to `next`; a finger moving towards smaller x (or y) heads to `next`.
 */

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

const FLICK_REST_DEFAULT = 100;
const DEFAULT_MOUSE_THRESHOLD = 8;

function thresholdFor(config: PagedSwipeConfig, input: SwipeInput): number {
  const fallback = Number.isFinite(config.threshold) ? Math.max(0, config.threshold) : PAGED_SWIPE_DEFAULTS.threshold;
  const specific = config.thresholds?.[input];
  if (specific !== undefined && Number.isFinite(specific)) return Math.max(0, specific);
  return input === "mouse" ? Math.min(fallback, DEFAULT_MOUSE_THRESHOLD) : fallback;
}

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
export const PAGED_SWIPE_IDLE: PagedSwipeState = { phase: "idle", context: PAGED_SWIPE_EMPTY_CONTEXT, progress: 0, target: null, lastWheel: null, claimed: false };

const idle = (context: PagedSwipeContext, lastWheel: number | null = null, claimed = false): PagedSwipeState => ({ phase: "idle", context, progress: 0, target: null, lastWheel, claimed });
const sideOf = (travel: number): SwipeSide | null => (travel > 0 ? "next" : travel < 0 ? "prev" : null);
const hasPage = (c: PagedSwipeContext, side: SwipeSide, wrap: boolean): boolean => (wrap ? c.hasPrev || c.hasNext : side === "next" ? c.hasNext : c.hasPrev);
const withSize = (c: PagedSwipeContext, size: number | undefined): PagedSwipeContext => (size === undefined || size === c.size ? c : { ...c, size });
const sizeOf = (c: PagedSwipeContext, size: number | undefined, config: PagedSwipeConfig): number => size ?? c.size ?? config.size;

/** Where the swipe may head for a movement (`main` along the swipe, `cross` across it), or null when it must not arm. */
function arming(c: PagedSwipeContext, main: number, cross: number, config: PagedSwipeConfig, gates: { ctrl: boolean; modifierHeld: boolean; canScrollFurther: boolean; band?: boolean }): SwipeSide | null {
  if (c.blocked || gates.ctrl || gates.canScrollFurther || !gates.modifierHeld) return null;
  if (Math.abs(main) <= 2 * Math.abs(cross)) return null;
  const side = sideOf(main);
  return side && (hasPage(c, side, config.wrap) || gates.band === true) ? side : null;
}

/** Whether something scrolled within the last `idle` ms before `t`. */
const scrolledRecently = (c: PagedSwipeContext, t: number, config: PagedSwipeConfig): boolean => c.scrolledAt != null && t - c.scrolledAt < config.idle;

/**
 * A rubber band: how far (px) to draw a travel of `over` px past the last page, for a page `size` px long. It starts at
 * `strength` px per px of travel, grows ever more slowly, stays under `size`, keeps the sign of `over`, and never turns
 * back. Use it on `travel` while a `band` swipe heads to a side with no page.
 */
export function rubberBand(over: number, size: number, strength = 0.55): number {
  const d = Math.max(1, size);
  const a = Math.abs(over);
  if (!(a > 0) || !(strength > 0)) return 0;
  const drawn = (1 - 1 / ((a * strength) / d + 1)) * d;
  return over < 0 ? -drawn : drawn;
}

/** Travel to progress: over the page size, −1 to 1, 0 towards a side with no page (unless `wrap`). */
export function swipeProgress(travel: number, size: number, c: PagedSwipeContext, wrap: boolean): number {
  const p = Math.max(-1, Math.min(1, travel / Math.max(1, size)));
  if (wrap) return p;
  if ((p < 0 && !c.hasPrev) || (p > 0 && !c.hasNext)) return 0;
  return p;
}

/** Speed towards `side` for a step of `delta` px over `dt` ms; 0 moving away. */
const towards = (delta: number, dt: number, side: SwipeSide | null): number => {
  if (dt <= 0 || side === null) return 0;
  const v = (side === "next" ? delta : -delta) / dt;
  return v > 0 ? v : 0;
};

type Tracking = Extract<PagedSwipeState, { phase: "tracking" }>;

/** A tracking state's samples: its own, or (written by hand without them) its `{ last, travel }`. */
const samplesOf = (s: Tracking, config: PagedSwipeConfig): ReadonlyArray<ReleaseSample> =>
  s.samples ?? addReleaseSample([], { t: s.last, travel: s.travel }, releaseWindowOf(config.releaseWindow));

/**
 * A tracking state: progress from the pages and size of `held` (the context the swipe armed with), not of `c`. Every
 * way into tracking, and every move while tracking, builds the state here, so each tracked sample is recorded once
 * (`before`: the samples so far, none on the way in).
 */
function track(c: PagedSwipeContext, held: PagedSwipeContext, input: SwipeInput, origin: { x: number; y: number }, travel: number, t: number, peak: number, sampleSize: number | undefined, config: PagedSwipeConfig, before: ReadonlyArray<ReleaseSample> = []): PagedSwipeState {
  const progress = swipeProgress(travel, sizeOf(held, sampleSize, config), held, config.wrap);
  const samples = addReleaseSample(before, { t, travel }, releaseWindowOf(config.releaseWindow));
  return { phase: "tracking", context: c, held, input, origin, travel, last: t, peak, progress, target: sideOf(progress), samples };
}

function end(s: Tracking, t: number, config: PagedSwipeConfig): PagedSwipeState {
  const commit = s.target !== null && (Math.abs(s.progress) >= config.commitFraction || s.peak >= config.commitVelocity);
  const samples = samplesOf(s, config);
  return {
    phase: "settling",
    context: s.context,
    input: s.input,
    outcome: commit ? "commit" : "cancel",
    ended: t,
    lastWheel: t,
    progress: s.progress,
    target: commit ? s.target : null,
    releaseVelocity: releaseVelocity(samples, t, { lookback: config.releaseWindow, rest: config.flickRest ?? FLICK_REST_DEFAULT }),
    samples,
  };
}

/** Something else took the pointer: the swipe settles back with nothing measured (no time to judge a rest by). */
const giveUp = (s: Tracking, c: PagedSwipeContext): PagedSwipeState => ({
  phase: "settling",
  context: c,
  input: s.input,
  outcome: "cancel",
  ended: s.last,
  lastWheel: s.last,
  progress: s.progress,
  target: null,
  releaseVelocity: 0,
  samples: [],
});

/** The paged swipe's pure transition function. Unmatched pairs return the state unchanged. */
export function pagedSwipeReducer(state: PagedSwipeState, event: PagedSwipeInput, config: PagedSwipeConfig = PAGED_SWIPE_DEFAULTS): PagedSwipeState {
  const y = config.along === "y";
  if (event.type === "context") {
    return { ...state, context: { ...state.context, hasPrev: event.hasPrev, hasNext: event.hasNext, size: event.size ?? state.context.size } };
  }
  if (event.type === "block") {
    const c = state.context.blocked === event.on ? state.context : { ...state.context, blocked: event.on };
    if (event.on && state.phase === "armed") return idle(c);
    if (event.on && state.phase === "tracking") return giveUp(state, c);
    return c === state.context ? state : { ...state, context: c };
  }
  if (event.type === "cancel") {
    // Settling too: a host that will never send `settled` (it went away mid-transition) must not leave it stuck. A
    // committing settle still takes its lockout for touch/wheel, while mouse has no momentum to swallow.
    if (state.phase === "settling" && state.outcome === "commit") {
      if (state.input === "mouse") return idle(state.context);
      return { phase: "lockout", context: state.context, until: state.ended + config.lockout, lastWheel: state.lastWheel, progress: 0, target: null };
    }
    if (state.phase === "armed" || state.phase === "settling") return idle(state.context);
    if (state.phase === "tracking") return giveUp(state, state.context);
    return state;
  }
  if (event.type === "scrolled") {
    const c: PagedSwipeContext = { ...state.context, scrolledAt: event.t };
    // A finger's swipe yields to the scroll; a wheel run or mouse drag ignores it.
    if (state.phase === "armed" && state.input === "touch") return idle(c);
    if (state.phase === "tracking" && state.input === "touch") return giveUp(state, c);
    return { ...state, context: c };
  }
  switch (state.phase) {
    case "idle": {
      if (event.type === "wheel") {
        if (state.context.blocked) return state;
        const fresh = state.lastWheel === null || event.t - state.lastWheel >= config.idle;
        if (!fresh && state.claimed) return { ...state, lastWheel: event.t };
        const main = y ? event.dy : event.dx;
        const cross = y ? event.dx : event.dy;
        const side = arming(state.context, main, cross, config, wheelGates(event, config));
        const c = withSize(state.context, event.size);
        if (side === null) return idle(c, event.t, true);
        if (Math.abs(main) >= thresholdFor(config, "wheel")) return track(c, c, "wheel", { x: 0, y: 0 }, main, event.t, 0, event.size, config);
        return { phase: "armed", context: c, input: "wheel", origin: { x: 0, y: 0 }, travel: main, cross, last: event.t, progress: 0, target: null };
      }
      if (event.type === "touch-start") {
        // A claimed start, or one right after a scroll (a flick that ran it to its end), is the page's until it lifts.
        if (state.context.blocked || event.claimed === true || scrolledRecently(state.context, event.t, config)) return state;
        return { phase: "armed", context: withSize(state.context, event.size), input: "touch", origin: { x: event.x, y: event.y }, travel: 0, cross: 0, last: event.t, progress: 0, target: null };
      }
      if (event.type === "mouse-start") {
        if (state.context.blocked || event.claimed === true) return state;
        return { phase: "armed", context: withSize(state.context, event.size), input: "mouse", origin: { x: event.x, y: event.y }, travel: 0, cross: 0, last: event.t, progress: 0, target: null };
      }
      return state;
    }
    case "armed": {
      if (event.type === "wheel") {
        if (state.input !== "wheel") return state;
        const main = y ? event.dy : event.dx;
        const cross = y ? event.dx : event.dy;
        // Every sample before the threshold must pass the rules too; a breach gives the run to scrolling.
        if (arming(state.context, main, cross, config, wheelGates(event, config)) === null) return idle(state.context, event.t, true);
        const c = withSize(state.context, event.size);
        const travel = state.travel + main;
        const crossTravel = state.cross + cross;
        // The run as a whole must stay along the swipe.
        if (Math.abs(crossTravel) > Math.abs(travel) / 2) return idle(c, event.t, true);
        if (Math.abs(travel) < thresholdFor(config, "wheel")) return { ...state, context: c, travel, cross: crossTravel, last: event.t };
        return track(c, c, "wheel", state.origin, travel, event.t, towards(main, event.t - state.last, sideOf(travel)), event.size, config);
      }
      if (event.type === "touch-move" || event.type === "mouse-move") {
        const kind: "touch" | "mouse" = event.type === "touch-move" ? "touch" : "mouse";
        if (state.input !== kind) return state;
        const main = y ? state.origin.y - event.y : state.origin.x - event.x;
        const cross = y ? event.x - state.origin.x : event.y - state.origin.y;
        const limit = thresholdFor(config, kind);
        const dist = Math.hypot(main, cross);
        // Finger jitter stays bit-identical to 26.11.64; mouse keeps sub-threshold travel for frame-delta entry velocity.
        if (dist < limit || (limit === 0 && dist === 0)) {
          return kind === "mouse" ? { ...state, travel: main, cross, last: event.t } : { ...state, last: event.t };
        }
        const side = arming(state.context, main, cross, config, { ctrl: false, modifierHeld: true, canScrollFurther: event.canScrollFurther ?? false, band: config.band });
        if (side === null) return idle(state.context);
        const c = withSize(state.context, event.size);
        const step = kind === "mouse" ? main - state.travel : main;
        return track(c, c, kind, state.origin, main, event.t, towards(step, event.t - state.last, side), event.size, config);
      }
      if (event.type === "tick") return state.input === "wheel" && event.t - state.last >= config.idle ? idle(state.context) : state;
      if (event.type === "touch-end" || event.type === "mouse-end") {
        return state.input === (event.type === "touch-end" ? "touch" : "mouse") ? idle(state.context) : state;
      }
      if (event.type === "touch-start") {
        if (event.claimed === true || scrolledRecently(state.context, event.t, config)) return idle(state.context);
        return { ...state, context: withSize(state.context, event.size), input: "touch", origin: { x: event.x, y: event.y }, travel: 0, cross: 0, last: event.t };
      }
      if (event.type === "mouse-start") {
        if (state.input !== "mouse") return state;
        if (event.claimed === true) return idle(state.context);
        return { ...state, context: withSize(state.context, event.size), origin: { x: event.x, y: event.y }, travel: 0, cross: 0, last: event.t };
      }
      return state;
    }
    case "tracking": {
      if (event.type === "wheel" || event.type === "touch-move" || event.type === "mouse-move") {
        const kind: SwipeInput = event.type === "wheel" ? "wheel" : event.type === "touch-move" ? "touch" : "mouse";
        if (state.input !== kind) return state;
        const travel =
          event.type === "wheel" ? state.travel + (y ? event.dy : event.dx) : y ? state.origin.y - event.y : state.origin.x - event.x;
        const side = sideOf(travel);
        // A wheel sample's step is its own delta: the difference of two travels can be a hair off it in floating
        // point, enough to tip a commit at the speed threshold.
        const step = event.type === "wheel" ? (y ? event.dy : event.dx) : travel - state.travel;
        const v = towards(step, event.t - state.last, side);
        const peak = side === sideOf(state.travel) ? Math.max(state.peak, v) : v;
        return track(state.context, state.held, state.input, state.origin, travel, event.t, peak, event.size, config, samplesOf(state, config));
      }
      if (event.type === "tick") return state.input === "wheel" && event.t - state.last >= config.idle ? end(state, event.t, config) : state;
      if (event.type === "touch-end" || event.type === "mouse-end") {
        const kind: SwipeInput = event.type === "touch-end" ? "touch" : "mouse";
        if (state.input !== kind) return state;
        // A pointer that rested before it lifted isn't flicking.
        return end(event.t - state.last > (config.flickRest ?? FLICK_REST_DEFAULT) ? { ...state, peak: 0 } : state, event.t, config);
      }
      return state;
    }
    case "settling": {
      if (event.type === "settled") {
        if (state.outcome === "commit") {
          if (state.input === "mouse") return idle(state.context);
          return { phase: "lockout", context: state.context, until: state.ended + config.lockout, lastWheel: state.lastWheel, progress: 0, target: null };
        }
        return state.input === "mouse" ? idle(state.context) : idle(state.context, state.lastWheel, false);
      }
      if (event.type === "wheel") return { ...state, lastWheel: event.t };
      return state;
    }
    case "lockout": {
      if (event.type === "wheel") return event.t >= state.until ? idle(state.context, event.t, true) : { ...state, lastWheel: event.t };
      if (event.type === "tick") {
        if (event.t < state.until) return state;
        return event.t - state.lastWheel < config.idle ? idle(state.context, state.lastWheel, true) : idle(state.context);
      }
      // A finger is not momentum: it may start a swipe at once. One that would not arm (claimed, or right after a
      // scroll) doesn't end the lockout.
      if (event.type === "touch-start") {
        if (event.claimed === true || scrolledRecently(state.context, event.t, config)) return state;
        return pagedSwipeReducer(idle(state.context), event, config);
      }
      // A mouse drag is not wheel momentum either: if unclaimed and unblocked, start immediately.
      if (event.type === "mouse-start") {
        if (state.context.blocked || event.claimed === true) return state;
        return pagedSwipeReducer(idle(state.context), event, config);
      }
      return state;
    }
    default:
      return state;
  }
}

function wheelGates(event: Extract<PagedSwipeInput, { type: "wheel" }>, config: PagedSwipeConfig): { ctrl: boolean; modifierHeld: boolean; canScrollFurther: boolean } {
  return { ctrl: event.modifiers.ctrl, modifierHeld: config.modifier === null || isHeld(event.modifiers, config.modifier), canScrollFurther: event.canScrollFurther ?? false };
}

/** When the next `tick` is due: a wheel run's idle end, or the end of the lockout; `null` when none is. */
export function pagedSwipeDeadline(state: PagedSwipeState, config: PagedSwipeConfig = PAGED_SWIPE_DEFAULTS): Deadline<PagedSwipeInput> | null {
  const tick = (t: number): PagedSwipeInput => ({ type: "tick", t });
  if ((state.phase === "armed" || state.phase === "tracking") && state.input === "wheel") return { at: state.last + config.idle, event: tick };
  if (state.phase === "lockout") return { at: state.until, event: tick };
  return null;
}

/** Options of {@link createPagedSwipe}. */
export interface PagedSwipeOptions {
  readonly clock: TimerSource;
  readonly config?: Partial<PagedSwipeConfig>;
}

/** A paged swipe on a clock: the idle and lockout timers are armed for you. */
export function createPagedSwipe(options: PagedSwipeOptions): Machine<PagedSwipeState, PagedSwipeInput> {
  const config: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, ...options.config };
  return createMachine<PagedSwipeState, PagedSwipeInput>({
    reducer: (state, event) => pagedSwipeReducer(state, event, config),
    initial: PAGED_SWIPE_IDLE,
    clock: options.clock,
    deadline: (state) => pagedSwipeDeadline(state, config),
  });
}
