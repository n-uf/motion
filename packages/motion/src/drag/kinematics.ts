/**
 * What both drag models read of a pointer, in one place: rect tests, the lift zone, the clamp onto the drawn space, and
 * the two readings of how fast the hand moves. Internal (only `inRect` is exported from `./drag`).
 */
import { SAME_SAMPLE, sampleOrder } from "../samples";
import type { Point, Rect } from "../shapes";

/**
 * How long after its last frame a release's own sample is stale, ms: from here on the time between was never drawn, so
 * the sample counts where the pointer went and none of that time. Also the gap from which the hand's speed reads two
 * samples as a rest or a lost stretch (`HAND_SPEED.gap`).
 */
export const RELEASE_STALE_MS = 40;

/** Whether `point` lies in `rect` grown by `margin` px on every side (shrunk, for a negative margin). */
export function inRect(rect: Rect, point: Point, margin = 0): boolean {
  return point.x >= rect.x - margin && point.x <= rect.x + rect.width + margin && point.y >= rect.y - margin && point.y <= rect.y + rect.height + margin;
}

/** How far `point` lies from `rect` (0 inside it). */
export const distanceTo = (rect: Rect, point: Point): number =>
  Math.hypot(Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width)), Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height)));

/** `point` onto `bounds`: itself inside it, else the nearest point of its edge, exactly (`x + width`, `y + height`). */
export const clampInto = (bounds: Rect, point: Point): Point => ({
  x: Math.min(Math.max(point.x, bounds.x), bounds.x + bounds.width),
  y: Math.min(Math.max(point.y, bounds.y), bounds.y + bounds.height),
});

/** Whether `point` lies in the lift zone: within `radius` px of where the drag was lifted, its edge included. */
export const inLiftZone = (point: Point, lift: Point, radius: number): boolean => Math.hypot(point.x - lift.x, point.y - lift.y) <= radius;

/**
 * The pointer's smoothed speed, px/ms, as the drag intent reads aiming: the straight way over the samples of the last
 * `span` ms (two at least), averaged half and half with the reading before. Unlike {@link HandSpeed} it counts every
 * frame, a still pointer's too, so it falls while the pointer rests; the hand's speed tells a rest from a lost stretch.
 */
export interface AimSpeed {
  /** The pointer at `t` ms. `reads` false: the sample is held, and the speed stays as it was (a sample no frame drew). */
  push(p: Point, t: number, reads: boolean): void;
  /** Forget the samples; the speed stays until the next one is read. */
  restart(): void;
  readonly speed: number;
}

export function createAimSpeed(span: number): AimSpeed {
  let samples: { x: number; y: number; t: number }[] = [];
  let speed = 0;
  return {
    push(p, t, reads) {
      samples.push({ x: p.x, y: p.y, t });
      while (samples.length > 2 && t - samples[0]!.t > span) samples.shift();
      const a = samples[0]!;
      if (reads) speed = speed * 0.5 + (Math.hypot(p.x - a.x, p.y - a.y) / Math.max(1, t - a.t)) * 0.5;
    },
    restart() {
      samples = [];
    },
    get speed() {
      return speed;
    },
  };
}

/**
 * The hand's speed, the one estimate a landing model's gates read when they ask "fast or slow": the slide count into a
 * touching lane, its entry (`slid`), the settle rule after a fling and the slow-path gate. Speeds are px/ms, as a landing
 * model's gates are.
 *
 * It is read over time, from the distinct samples since the hand last started:
 * - `step`, the newest step alone: a speed-up reads at once.
 * - `long`, over the newest samples that span at least `span` ms and `steps` steps. A speed's error comes from the
 *   timestamps at its two ends, a share of a frame each, so the span holds several frames: a fling whose timestamps
 *   jitter never reads slow over it. Unknown (null) until the samples since the hand started span that much.
 * - `speed`, the larger of the two (`long` unknown: `step`), so a speed-up reads at once and a slow-down only once it has
 *   lasted the span.
 * - `steady`, a slide's evidence: `long` known, and the newest step not faster than `accelerating` times it, so a hand
 *   gathering speed out of a hesitation or a rest is no slide yet.
 *
 * A gap of `gap` ms or more between two samples is a rest or a stroke the host lost samples of, and the hand tells them
 * apart by what it saw (decision record 0014):
 * - **A rest** starts the hand again: the samples before it never count. It is a rest when the pointer was seen standing
 *   still for `still` ms of it (`hold`: a host that updates per frame reports a rest as it happens), or when the pointer
 *   moved across it less than `carry` times the hand's speed so far (a host that sends nothing while the pointer rests),
 *   or when the hand has no speed yet.
 * - **A lost stretch** (the pointer moved across it at about the hand's speed: frames the host dropped) carries the hand
 *   on: the lost frames are filled in on a straight line at the gap's mean speed, so `long`, `speed` and `steady` read as
 *   if they had come. A shorter interval of `fill` frames or more is filled in the same way.
 *
 * Either way the gap's own `step` is unknown (Infinity) unless it is no longer than `slowStep` px (a hand creeping a
 * pixel at a time, which reads slow): a gap may end a rest, so it is never a slow step, and a rest is never averaged into
 * the next fling. Across a lost stretch `speed` and `steady` read its mean, so a slide through it counts on.
 *
 * A sample under `SAME_SAMPLE` (1 ms) past the newest one the hand holds is the same sample (a release read a fraction
 * of a millisecond after the last frame): it is left out, so `step`, `long`, `speed` and `steady` read as they did
 * before it (the pointer's rest seen so far included), instead of reading its few pixels over so short a time as a slow
 * step. In a run of such samples (a host sampling above 1 kHz) the first one that lies 1 ms or more past the newest held
 * is a sample, read over its whole interval from it. A sample whose time lies before the newest held's (an event's time
 * against a frame's; times are expected never to go back) is left out in the same way, however far behind it lies. Two
 * of them, both `gap` ms or more behind, the second stamped `still` ms (at least 1 ms) or more later than the first,
 * with no in-order sample 1 ms or more past the newest held and no repeated frame (`hold`) between (a sample under 1 ms
 * past it is the same sample and ends nothing), are a clock that stepped back: the hand starts again from the second,
 * its step unknown. Known and accepted: two stale samples that far behind and that far apart restart the hand though
 * the clock did not step; a clock that stepped back by up to `gap` + `still` ms and one sample goes on by itself, its
 * first interval read short.
 *
 * Internal to the landing model (not exported from `./drag`).
 */
export interface HandSpeed {
  /** A distinct sample of the pointer at `t` ms. */
  push(p: Point, t: number): void;
  /** The pointer seen where its last sample was, at `t` ms (a repeated sample): standing still since. */
  hold(t: number): void;
  /** Forget every sample: the next one starts the hand. */
  reset(): void;
  readonly step: number;
  readonly long: number | null;
  readonly speed: number;
  readonly steady: boolean;
}

/** The crawl threshold: the longest step over a gap that still reads slow, a length in px (not a speed). */
const HAND_SLOW_STEP = 3;

export interface HandSpeedOptions {
  /** How long the samples `long` reads must span, ms. */
  readonly span: number;
  /** How many steps they must hold, at least. */
  readonly steps: number;
  /** A gap between two samples this long or longer is a rest or a lost stretch, ms. */
  readonly gap: number;
  /**
   * The longest step over a gap that still reads as the speed it is, px (`HAND_SLOW_STEP`, 3 by default; a length, not
   * a speed, so a landing model's `gates.stepSpeed` does not set it): a hand creeping a pixel or two at a time reads
   * slow; a longer step over a gap (a fling out of a rest) is unknown.
   */
  readonly slowStep: number;
  /** How long the pointer seen standing still makes a gap a rest, whatever it moved across it, ms. */
  readonly still: number;
  /**
   * The least share of the hand's speed so far the pointer must move at across a gap for the gap to be a lost stretch
   * rather than a rest.
   */
  readonly carry: number;
  /** An interval this many frames long or longer (a frame: the longest interval of the samples held) is filled in. */
  readonly fill: number;
  /** How much faster than `long` the newest step may be and the hand still be steady (a slide). */
  readonly accelerating: number;
  /** How much faster `long` may read than half a span before and the hand still be steady (not gathering speed). */
  readonly gathering: number;
}

/**
 * The defaults: at least 48 ms and 5 steps (48 ms at 125 Hz, 80 ms at 60 Hz), so a fling at 2.4 px/ms whose timestamps
 * are off by up to half a frame at 125 Hz, or a third at 60 Hz, still reads above 2 px/ms; a gap of 40 ms (more than
 * two 60 Hz frames with their timestamps half a frame off; a landing model takes the smaller of it and its `pause`); a
 * rest seen for 20 ms (more than a 60 Hz frame, so the repeated sample a host sends within the frame of a move is no
 * rest); a lost stretch at half the hand's speed or more (a rest of 40 ms or more ends with one frame's step, a third of
 * the gap at most, so a hand resuming at its speed reads as resting); filled from two and a half frames (a frame whose
 * timestamps are off by half a frame lasts two at most, so jitter alone is never filled); steady up to 1.5 times.
 */
export const HAND_SPEED: HandSpeedOptions = { span: 48, steps: 5, gap: RELEASE_STALE_MS, slowStep: HAND_SLOW_STEP, still: 20, carry: 0.5, fill: 2.5, accelerating: 1.5, gathering: 1.25 };

/** The most frames a lost stretch is filled with: the newest ones (more than the span and a half reads). */
const FILL_MAX = 32;

export function createHandSpeed(options: Partial<HandSpeedOptions> = {}): HandSpeed {
  const o = { ...HAND_SPEED, ...options };
  let samples: { p: Point; t: number }[] = [];
  /** The newest step as `speed` and `steady` read it: across a lost stretch, its mean. */
  let newest = Infinity;
  /** The newest step as `step` reads it: across a gap, unknown unless a crawl. */
  let step = Infinity;
  let long: number | null = null;
  /** `long` as it read at the samples of the last span, oldest first. */
  let longs: { t: number; v: number }[] = [];
  /** When the pointer was last seen standing still at the newest sample (`hold`), or null. */
  let heldTo: number | null = null;
  /** The earliest time of the run of samples `gap` ms or more before the newest held that is going on, or null. */
  let behind: number | null = null;
  const dist = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
  /** The path over the samples held. */
  const path = (): number => {
    let sum = 0;
    for (let i = 1; i < samples.length; i++) sum += dist(samples[i - 1]!.p, samples[i]!.p);
    return sum;
  };
  /** The hand's speed so far: `long`, else over the samples held (two at least), else null. */
  const sofar = (): number | null => {
    if (long !== null) return long;
    const first = samples[0]!;
    const lastT = samples[samples.length - 1]!.t;
    return samples.length > 1 && lastT > first.t ? path() / (lastT - first.t) : null;
  };
  /** One sample into the window (a real one, or a lost frame filled in). */
  const add = (p: Point, t: number): void => {
    const last = samples[samples.length - 1];
    if (!last) newest = step = Infinity;
    else {
      const d = dist(last.p, p);
      newest = step = d / (t - last.t);
    }
    samples.push({ p, t });
    // Keep the newest samples that span the window, and no more.
    while (samples.length > o.steps + 1 && t - samples[1]!.t >= o.span) samples.shift();
    const first = samples[0]!;
    if (samples.length > o.steps && t - first.t >= o.span) {
      long = path() / (t - first.t);
      longs.push({ t, v: long });
      while (longs.length > 1 && t - longs[1]!.t >= o.span / 2) longs.shift();
    } else long = null;
  };
  return {
    push(p, t) {
      const last = samples[samples.length - 1];
      const seenStill = !!last && heldTo !== null && heldTo - last.t >= o.still;
      if (!last) {
        heldTo = behind = null;
        add(p, t);
        return;
      }
      const dt = t - last.t;
      // The same sample: nothing about the hand changes, the pointer's rest seen so far included (a release read under a
      // millisecond after the last frame never reads slow, and a run of such samples is read from the first one a
      // millisecond or more past the newest held). One that lies before the newest held (an event's time against a
      // frame's) is left out the same way, however far behind it lies: one late stamp is no clock step. Only two of
      // them, both `gap` ms or more behind (the first noted in `behind`) and `still` ms or more apart, with no in-order
      // sample or repeated frame between, are a clock that stepped back, and the hand starts again from the second. The
      // two lie at least `SAME_SAMPLE` apart whatever `still` is: stamps closer than that are one sample. A sample under
      // it past the newest held is left out, and a run of them is read from the first one that lies this far past the
      // newest sample held, over the whole interval (`sampleOrder`, shared with the release velocity).
      if (sampleOrder(last.t, t) !== "next") {
        if (dt > -Math.max(o.gap, SAME_SAMPLE)) return;
        if (behind === null || t < behind) behind = t;
        if (t - behind < Math.max(o.still, SAME_SAMPLE)) return;
        heldTo = behind = null;
        samples = [{ p, t }];
        newest = step = Infinity;
        long = null;
        longs = [];
        return;
      }
      heldTo = behind = null;
      const d = dist(last.p, p);
      // The gap's own step: it may end a rest, so it is unknown unless it is a crawl.
      const across = d <= o.slowStep ? d / dt : Infinity;
      if (dt >= o.gap) {
        const v = sofar();
        if (seenStill || v === null || d / dt < v * o.carry) {
          // A rest: the hand starts again here.
          samples = [{ p, t }];
          newest = step = across;
          long = null;
          longs = [];
          return;
        }
      }
      // A lost stretch, or an interval of `fill` frames or more the pointer didn't rest in: the frames the host lost,
      // filled in on a straight line at the mean speed across it. A frame is the longest interval held, so a jittered
      // frame never fills in more frames than were lost: the span `long` reads still holds `steps` frames of real time,
      // and a fling whose timestamps jitter still never reads slow across it.
      let frame = 1;
      for (let i = 1; i < samples.length; i++) frame = Math.max(frame, samples[i]!.t - samples[i - 1]!.t);
      if (!seenStill && samples.length > 1 && (dt >= o.gap || dt >= o.fill * frame)) {
        const n = Math.floor(dt / frame);
        for (let i = Math.max(1, n - FILL_MAX); i < n; i++) add({ x: last.p.x + ((p.x - last.p.x) * i) / n, y: last.p.y + ((p.y - last.p.y) * i) / n }, last.t + (dt * i) / n);
      }
      add(p, t);
      if (dt >= o.gap) step = across;
    },
    hold(t) {
      const last = samples[samples.length - 1];
      // A repeated frame in order ends a run of stale samples, as a sample in order does.
      if (last && t > last.t) {
        heldTo = t;
        behind = null;
      }
    },
    reset() {
      samples = [];
      newest = step = Infinity;
      long = null;
      longs = [];
      heldTo = behind = null;
    },
    get step() {
      return step;
    },
    get long() {
      return long;
    },
    get speed() {
      return long === null ? newest : Math.max(newest, long);
    },
    get steady() {
      // Known for half a span, not faster now than then by more than `gathering`, and the newest step in line with it.
      const then = longs[0];
      return long !== null && newest <= long * o.accelerating && !!then && longs[longs.length - 1]!.t - then.t >= o.span / 2 && long <= then.v * o.gathering;
    },
  };
}
