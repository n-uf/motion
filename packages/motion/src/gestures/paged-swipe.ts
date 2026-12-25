import { createMachine, type Deadline, type Machine } from "./machine";
import {
  arming,
  end,
  giveUp,
  idle,
  rubberBand,
  samplesOf,
  scrolledRecently,
  sideOf,
  swipeProgress,
  thresholdFor,
  towards,
  track,
  wheelGates,
  withSize,
} from "./paged-swipe-helpers";
import {
  FLICK_REST_DEFAULT,
  PAGED_SWIPE_DEFAULTS,
  PAGED_SWIPE_EMPTY_CONTEXT,
  PAGED_SWIPE_IDLE,
  type PagedSwipeBase,
  type PagedSwipeConfig,
  type PagedSwipeContext,
  type PagedSwipeInput,
  type PagedSwipeOptions,
  type PagedSwipeState,
  type SwipeInput,
  type SwipeSide,
} from "./paged-swipe-types";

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

export { PAGED_SWIPE_DEFAULTS, PAGED_SWIPE_EMPTY_CONTEXT, PAGED_SWIPE_IDLE, rubberBand, swipeProgress };
export type {
  PagedSwipeBase,
  PagedSwipeConfig,
  PagedSwipeContext,
  PagedSwipeInput,
  PagedSwipeOptions,
  PagedSwipeState,
  SwipeInput,
  SwipeSide,
};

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
      // The same sum as `pagedSwipeDeadline`: `t - last` can round to just under `idle` at the deadline itself.
      if (event.type === "tick") return state.input === "wheel" && event.t >= state.last + config.idle ? idle(state.context) : state;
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
      if (event.type === "tick") return state.input === "wheel" && event.t >= state.last + config.idle ? end(state, event.t, config) : state;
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

/** When the next `tick` is due: a wheel run's idle end, or the end of the lockout; `null` when none is. */
export function pagedSwipeDeadline(state: PagedSwipeState, config: PagedSwipeConfig = PAGED_SWIPE_DEFAULTS): Deadline<PagedSwipeInput> | null {
  const tick = (t: number): PagedSwipeInput => ({ type: "tick", t });
  if ((state.phase === "armed" || state.phase === "tracking") && state.input === "wheel") return { at: state.last + config.idle, event: tick };
  if (state.phase === "lockout") return { at: state.until, event: tick };
  return null;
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
