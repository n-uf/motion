import { isHeld } from "./modifiers";
import {
  FLICK_REST_DEFAULT,
  PAGED_SWIPE_DEFAULTS,
  type PagedSwipeConfig,
  type PagedSwipeContext,
  type PagedSwipeInput,
  type PagedSwipeState,
  type SwipeInput,
  type SwipeSide,
} from "./paged-swipe-types";
import { addReleaseSample, releaseVelocity, releaseWindowOf, type ReleaseSample } from "./release-velocity";

const DEFAULT_MOUSE_THRESHOLD = 8;

export function thresholdFor(config: PagedSwipeConfig, input: SwipeInput): number {
  const fallback = Number.isFinite(config.threshold) ? Math.max(0, config.threshold) : PAGED_SWIPE_DEFAULTS.threshold;
  const specific = config.thresholds?.[input];
  if (specific !== undefined && Number.isFinite(specific)) return Math.max(0, specific);
  return input === "mouse" ? Math.min(fallback, DEFAULT_MOUSE_THRESHOLD) : fallback;
}

export const idle = (context: PagedSwipeContext, lastWheel: number | null = null, claimed = false): PagedSwipeState => ({
  phase: "idle",
  context,
  progress: 0,
  target: null,
  lastWheel,
  claimed,
});

export const sideOf = (travel: number): SwipeSide | null => (travel > 0 ? "next" : travel < 0 ? "prev" : null);

const hasPage = (c: PagedSwipeContext, side: SwipeSide, wrap: boolean): boolean =>
  wrap ? c.hasPrev || c.hasNext : side === "next" ? c.hasNext : c.hasPrev;

export const withSize = (c: PagedSwipeContext, size: number | undefined): PagedSwipeContext =>
  size === undefined || size === c.size ? c : { ...c, size };

const sizeOf = (c: PagedSwipeContext, size: number | undefined, config: PagedSwipeConfig): number => size ?? c.size ?? config.size;

/** Where the swipe may head for a movement (`main` along the swipe, `cross` across it), or null when it must not arm. */
export function arming(
  c: PagedSwipeContext,
  main: number,
  cross: number,
  config: PagedSwipeConfig,
  gates: { ctrl: boolean; modifierHeld: boolean; canScrollFurther: boolean; band?: boolean },
): SwipeSide | null {
  if (c.blocked || gates.ctrl || gates.canScrollFurther || !gates.modifierHeld) return null;
  if (Math.abs(main) <= 2 * Math.abs(cross)) return null;
  const side = sideOf(main);
  return side && (hasPage(c, side, config.wrap) || gates.band === true) ? side : null;
}

/** Whether something scrolled within the last `idle` ms before `t`. */
export const scrolledRecently = (c: PagedSwipeContext, t: number, config: PagedSwipeConfig): boolean =>
  c.scrolledAt != null && t - c.scrolledAt < config.idle;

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
export const towards = (delta: number, dt: number, side: SwipeSide | null): number => {
  if (dt <= 0 || side === null) return 0;
  const v = (side === "next" ? delta : -delta) / dt;
  return v > 0 ? v : 0;
};

type Tracking = Extract<PagedSwipeState, { phase: "tracking" }>;

/** A tracking state's samples: its own, or (written by hand without them) its `{ last, travel }`. */
export const samplesOf = (s: Tracking, config: PagedSwipeConfig): ReadonlyArray<ReleaseSample> =>
  s.samples ?? addReleaseSample([], { t: s.last, travel: s.travel }, releaseWindowOf(config.releaseWindow));

/**
 * A tracking state: progress from the pages and size of `held` (the context the swipe armed with), not of `c`. Every
 * way into tracking, and every move while tracking, builds the state here, so each tracked sample is recorded once
 * (`before`: the samples so far, none on the way in).
 */
export function track(
  c: PagedSwipeContext,
  held: PagedSwipeContext,
  input: SwipeInput,
  origin: { x: number; y: number },
  travel: number,
  t: number,
  peak: number,
  sampleSize: number | undefined,
  config: PagedSwipeConfig,
  before: ReadonlyArray<ReleaseSample> = [],
): PagedSwipeState {
  const progress = swipeProgress(travel, sizeOf(held, sampleSize, config), held, config.wrap);
  const samples = addReleaseSample(before, { t, travel }, releaseWindowOf(config.releaseWindow));
  return { phase: "tracking", context: c, held, input, origin, travel, last: t, peak, progress, target: sideOf(progress), samples };
}

export function end(s: Tracking, t: number, config: PagedSwipeConfig): PagedSwipeState {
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
export const giveUp = (s: Tracking, c: PagedSwipeContext): PagedSwipeState => ({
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

export function wheelGates(
  event: Extract<PagedSwipeInput, { type: "wheel" }>,
  config: PagedSwipeConfig,
): { ctrl: boolean; modifierHeld: boolean; canScrollFurther: boolean } {
  return {
    ctrl: event.modifiers.ctrl,
    modifierHeld: config.modifier === null || isHeld(event.modifiers, config.modifier),
    canScrollFurther: event.canScrollFurther ?? false,
  };
}
