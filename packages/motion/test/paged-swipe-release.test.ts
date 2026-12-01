/**
 * The release velocity: the estimator's rule (`releaseVelocity`), the paged swipe's samples and its `releaseVelocity`,
 * and the wrong versions the rule's properties rule out (the `mutants` block at the end runs them).
 */
import { describe, expect, it } from "vitest";
import { createHandSpeed } from "../src/drag/hand-speed";
import {
  PAGED_SWIPE_DEFAULTS,
  PAGED_SWIPE_IDLE,
  pagedSwipeReducer,
  RELEASE_RULE,
  releaseVelocity,
  rubberBand,
  type PagedSwipeConfig,
  type PagedSwipeContext,
  type PagedSwipeInput,
  type PagedSwipeState,
  type ReleaseRule,
  type ReleaseSample,
} from "../src/gestures";
import { pagedSwipeReducer as legacyReducer, type PagedSwipeConfig as LegacyConfig } from "./legacy/paged-swipe-26.11.64";

/** A small seeded generator, so a failure names its seed. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Estimator = (samples: ReadonlyArray<ReleaseSample>, endedAt: number, rule?: Partial<ReleaseRule>) => number;

interface Reading {
  /** The shortest span read, ms (16; 0 for none). */
  readonly minSpan: number;
  /** Stamps under 1 ms apart are one sample. */
  readonly same: boolean;
  /** A sample exactly `window` old is in. */
  readonly inclusive: boolean;
  /** The rest rule applies. */
  readonly rest: boolean;
  /** The longest window, ms (1000). */
  readonly lookbackMax: number;
  /** The most samples read (64). */
  readonly samplesMax: number;
  /** An infinite rest is no rest (else it reads as the default). */
  readonly infiniteRest: boolean;
}

const RULE_WORDS: Reading = { minSpan: 16, same: true, inclusive: true, rest: true, lookbackMax: 1000, samplesMax: 64, infiniteRest: true };

/** The samples that count, written from the rule's words (finite, in order, 1 ms apart), sharing no code with the source. */
function counted(samples: ReadonlyArray<ReleaseSample>, same: boolean): ReleaseSample[] {
  const kept: ReleaseSample[] = [];
  for (const s of samples) {
    if (!Number.isFinite(s.t) || !Number.isFinite(s.travel)) continue;
    const newest = kept[kept.length - 1];
    if (newest !== undefined && (s.t < newest.t || (same && s.t - newest.t < 1))) continue;
    kept.push(s);
  }
  return kept;
}

/** The oracle: the rule as the docs say it, with each part switchable (the switched-off parts are mutants). */
function reference(reading: Reading): Estimator {
  return (samples, endedAt, rule = {}) => {
    const asked = rule.lookback ?? RELEASE_RULE.lookback;
    const window = asked > 0 ? Math.min(asked, reading.lookbackMax) : RELEASE_RULE.lookback;
    const restAsked = rule.rest ?? RELEASE_RULE.rest;
    const rest = restAsked >= 0 && (reading.infiniteRest || Number.isFinite(restAsked)) ? restAsked : RELEASE_RULE.rest;
    const kept = counted(samples, reading.same);
    const last = kept[kept.length - 1];
    if (last === undefined) return 0;
    // Ended before the newest sample, more than `rest` after it, or at no time at all.
    if (reading.rest && !(endedAt - last.t >= 0 && endedAt - last.t <= rest)) return 0;
    const recent = kept.filter((s) => (reading.inclusive ? last.t - s.t <= window : last.t - s.t < window)).slice(-reading.samplesMax);
    const first = recent[0];
    if (first === undefined || recent.length < 2) return 0;
    const v = (last.travel - first.travel) / Math.max(last.t - first.t, reading.minSpan);
    return Number.isFinite(v) ? v : 0;
  };
}

const oracle: Estimator = reference(RULE_WORDS);

/** A host's own measurement of what it drew: a 50 ms secant of the drawn offset, 0 after a rest, px/s. */
function measuredBefore(frames: ReadonlyArray<{ t: number; d: number }>, liftedAt: number, flickRestMs: number): number {
  const last = frames[frames.length - 1];
  if (last == null || liftedAt - last.t > flickRestMs) return 0;
  const recent = frames.filter((frame) => last.t - frame.t <= 50);
  const first = recent[0];
  if (first == null || last.t <= first.t) return 0;
  return ((last.d - first.d) / (last.t - first.t)) * 1000;
}

/** A follow with a corner: the travel up to `knee`, then a rubber band under `cap`; 0 at or below 0. */
const cornerFollow =
  (knee: number, cap: number) =>
  (travel: number): number =>
    travel <= 0 ? 0 : travel <= knee ? travel : Math.min(cap, knee + rubberBand(travel - knee, cap - knee));

const mapped = (samples: ReadonlyArray<ReleaseSample>, f: (travel: number) => number): ReleaseSample[] => samples.map((s) => ({ t: s.t, travel: f(s.travel) }));

const close = (a: number, b: number, rel = 1e-12): boolean => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

/** A stream of samples whose speed changes at every step: times on an eighth of a ms (exact in binary). */
function stream(random: () => number, options: { minStep?: number } = {}): ReleaseSample[] {
  const minStep = options.minStep ?? 2;
  const n = 2 + Math.floor(random() * 28);
  let t = Math.round(random() * 80_000) / 8;
  let travel = (random() - 0.5) * 400;
  const out: ReleaseSample[] = [{ t, travel }];
  for (let i = 1; i < n; i += 1) {
    const dt = Math.round((minStep + random() * (20 - minStep)) * 8) / 8;
    t += dt;
    travel += (random() * 10 - 5) * dt;
    out.push({ t, travel });
  }
  return out;
}

const DRAWS: ReadonlyArray<(travel: number) => number> = [(x) => x, (x) => -x, cornerFollow(60, 180), cornerFollow(15, 40)];

// Each property returns null when it holds, else what failed.
type Property = (estimate: Estimator) => string | null;

const PROPERTIES: Record<string, Property> = {
  "varying speed inside the window, against the oracle": (estimate) => {
    const random = rng(61_701);
    for (let i = 0; i < 400; i += 1) {
      const samples = mapped(stream(random), DRAWS[i % DRAWS.length]!);
      const endedAt = samples[samples.length - 1]!.t + random() * 130;
      const got = estimate(samples, endedAt);
      const want = oracle(samples, endedAt);
      if (!close(got, want)) return `case ${i}: ${got} against ${want}`;
    }
    return null;
  },
  "a sample exactly a window old is in, one a hair older is out": (estimate) => {
    const inside = estimate([{ t: 0, travel: 0 }, { t: 10, travel: 5 }, { t: 50, travel: 30 }], 50);
    const outside = estimate([{ t: -1e-6, travel: 0 }, { t: 10, travel: 5 }, { t: 50, travel: 30 }], 50);
    return close(inside, 30 / 50) && close(outside, 25 / 40) ? null : `${inside}, ${outside}`;
  },
  "a short window is read over 16 ms": (estimate) => {
    const v = estimate([{ t: 0, travel: 0 }, { t: 200, travel: 0 }, { t: 202, travel: 3 }], 203);
    return close(v, 3 / 16) ? null : `${v}`;
  },
  "stamps under 1 ms apart are one sample": (estimate) => {
    const one = estimate([{ t: 0, travel: 0 }, { t: 200, travel: 0 }, { t: 200.5, travel: 3 }], 201);
    // In a run of such stamps the first 1 ms or more past the newest kept counts: 101.2 is the third sample.
    const run = estimate([{ t: 70, travel: 0 }, { t: 100, travel: 6 }, { t: 100.4, travel: 7 }, { t: 100.8, travel: 8 }, { t: 101.2, travel: 9 }, { t: 151.2, travel: 19 }], 152);
    return one === 0 && close(run, (19 - 9) / 50) ? null : `${one}, ${run}`;
  },
  "a rest of more than `rest` gives 0; an end before the newest sample gives 0": (estimate) => {
    const samples: ReleaseSample[] = [{ t: 0, travel: 0 }, { t: 20, travel: 10 }, { t: 40, travel: 20 }];
    const atRest = estimate(samples, 140);
    const rested = estimate(samples, 141);
    const before = estimate(samples, 39);
    return close(atRest, 0.5) && rested === 0 && before === 0 ? null : `${atRest}, ${rested}, ${before}`;
  },
  "the sign follows the last motion": (estimate) => {
    const out: ReleaseSample[] = [];
    for (let t = 0; t <= 50; t += 10) out.push({ t, travel: 2 * t });
    for (let t = 60; t <= 100; t += 10) out.push({ t, travel: 100 - (t - 50) / 2 });
    const v = estimate(out, 100);
    return close(v, (75 - 100) / 50) ? null : `${v}`;
  },
  "a 50 ms secant of the drawn offset, with and without a follow curve": (estimate) => {
    const frames: ReadonlyArray<ReleaseSample> = [{ t: 0, travel: 0 }, { t: 60, travel: 30 }, { t: 80, travel: 50 }, { t: 100, travel: 70 }];
    const slowed: ReadonlyArray<ReleaseSample> = [...frames, { t: 110, travel: 72 }];
    for (const draw of [(x: number) => x, cornerFollow(40, 100)]) {
      for (const [samples, lift] of [[frames, 104], [frames, 260], [slowed, 114]] as const) {
        const drawn = mapped(samples, draw);
        const got = estimate(drawn, lift) * 1000;
        const want = measuredBefore(drawn.map((s) => ({ t: s.t, d: s.travel })), lift, 100);
        if (!close(got, want, 1e-9)) return `lift ${lift}: ${got} against ${want} px/s`;
      }
    }
    return close(estimate(slowed, 114), 0.84) ? null : `slowed: ${estimate(slowed, 114)}`;
  },
  "on straight steady motion its size is the hand speed": (estimate) => {
    const random = rng(61_702);
    for (let i = 0; i < 100; i += 1) {
      const v = (random() < 0.5 ? -1 : 1) * (0.2 + random() * 3);
      const hand = createHandSpeed();
      const samples: ReleaseSample[] = [];
      let t = 1000 * random();
      for (let k = 0; k < 40; k += 1) {
        t += 4 + random() * 13;
        hand.push({ x: v * t, y: 0 }, t);
        samples.push({ t, travel: v * t });
      }
      const got = Math.abs(estimate(samples, t));
      if (!close(got, hand.speed, 1e-9)) return `case ${i}: ${got} against the hand's ${hand.speed}`;
    }
    return null;
  },
  "a linear map scales it, a negation negates it": (estimate) => {
    const random = rng(61_703);
    for (let i = 0; i < 300; i += 1) {
      const samples = stream(random);
      const endedAt = samples[samples.length - 1]!.t + random() * 90;
      const c = (random() - 0.5) * 6;
      const base = estimate(samples, endedAt);
      if (!close(estimate(mapped(samples, (x) => c * x), endedAt), c * base, 1e-9)) return `case ${i}: c = ${c}`;
      if (estimate(mapped(samples, (x) => -x), endedAt) !== -base) return `case ${i}: negation`;
    }
    return null;
  },
  "only time differences count": (estimate) => {
    const random = rng(61_704);
    for (let i = 0; i < 300; i += 1) {
      const samples = stream(random);
      const endedAt = samples[samples.length - 1]!.t + Math.round(random() * 1000) / 8;
      const k = Math.round((random() - 0.5) * 2e5);
      const shifted = samples.map((s) => ({ t: s.t + k, travel: s.travel }));
      if (estimate(shifted, endedAt + k) !== estimate(samples, endedAt)) return `case ${i}: shift ${k}`;
    }
    return null;
  },
  "it needs only two numbers and a list": (estimate) => {
    const random = rng(61_705);
    for (let i = 0; i < 200; i += 1) {
      const samples = stream(random);
      const rule = { lookback: 20 + random() * 60, rest: 30 + random() * 100 };
      const endedAt = samples[samples.length - 1]!.t + random() * 150;
      if (!close(estimate(samples, endedAt, rule), oracle(samples, endedAt, rule))) return `case ${i}`;
    }
    return null;
  },
  "a window of at most 1000 ms, and at most the newest 64 samples": (estimate) => {
    // 81 samples over 2000 ms, accelerating: the newest 64 reach back to 425 ms, a 1000 ms window to 1000 ms.
    const long: ReleaseSample[] = Array.from({ length: 81 }, (_, k) => ({ t: 25 * k, travel: (25 * k) ** 2 / 1000 }));
    for (const lookback of [Number.POSITIVE_INFINITY, 2000]) {
      const v = estimate(long, 2000, { lookback });
      if (!close(v, (4000 - 1000) / 1000)) return `lookback ${lookback}: ${v}`;
    }
    // 200 samples within 400 ms and a 1000 ms window: the newest 64 count, from the 137th.
    const many: ReleaseSample[] = Array.from({ length: 200 }, (_, k) => ({ t: 2 * k, travel: k * k }));
    const v = estimate(many, 398, { lookback: 1000 });
    return close(v, (199 ** 2 - 136 ** 2) / (2 * (199 - 136))) ? null : `200 samples: ${v}`;
  },
  "an infinite rest is no rest; NaN or a negative one is the default": (estimate) => {
    const samples: ReleaseSample[] = [{ t: 0, travel: 0 }, { t: 20, travel: 10 }, { t: 40, travel: 20 }];
    const never = estimate(samples, 5040, { rest: Number.POSITIVE_INFINITY });
    const nan = estimate(samples, 5040, { rest: Number.NaN });
    const negative = estimate(samples, 140, { rest: -1 });
    return close(never, 0.5) && nan === 0 && close(negative, 0.5) ? null : `${never}, ${nan}, ${negative}`;
  },
};

describe("releaseVelocity: the rule", () => {
  for (const [name, property] of Object.entries(PROPERTIES)) {
    it(`property: ${name}`, () => {
      expect(property(releaseVelocity)).toBeNull();
    });
  }

  it("samples that are not finite numbers, or stamped behind the newest, are left out; the result is always a number", () => {
    const random = rng(61_706);
    for (let i = 0; i < 300; i += 1) {
      const samples: ReleaseSample[] = stream(random).map((s) => {
        const r = random();
        if (r < 0.08) return { t: Number.NaN, travel: s.travel };
        if (r < 0.16) return { t: s.t, travel: r < 0.12 ? Number.POSITIVE_INFINITY : Number.NaN };
        if (r < 0.24) return { t: s.t - 40, travel: s.travel };
        return s;
      });
      const endedAt = random() < 0.1 ? Number.NaN : (samples[samples.length - 1]?.t ?? 0) + random() * 50;
      const v = releaseVelocity(samples, endedAt);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBe(oracle(samples, endedAt));
    }
  });

  it("an empty list, one sample, or a rule outside its range", () => {
    expect(releaseVelocity([], 0)).toBe(0);
    expect(releaseVelocity([{ t: 0, travel: 5 }], 0)).toBe(0);
    const samples: ReleaseSample[] = [{ t: 0, travel: 0 }, { t: 30, travel: 30 }, { t: 60, travel: 90 }];
    for (const window of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const want = window === Number.POSITIVE_INFINITY ? 90 / 60 : 60 / 30;
      expect(releaseVelocity(samples, 60, { lookback: window })).toBeCloseTo(want, 12);
    }
    expect(releaseVelocity(samples, 160, { rest: Number.NaN })).toBeCloseTo(2, 12);
    expect(releaseVelocity(samples, 161, { rest: Number.NaN })).toBe(0);
    expect(releaseVelocity(samples, 159, { rest: -5 })).toBeCloseTo(2, 12);
  });
});

// The paged swipe's side.

const CONTEXT: PagedSwipeContext = { hasPrev: true, hasNext: true, size: 400, blocked: false, scrolledAt: null };
const STARTED: PagedSwipeState = { ...PAGED_SWIPE_IDLE, context: CONTEXT };

function run(events: ReadonlyArray<PagedSwipeInput>, config: PagedSwipeConfig = PAGED_SWIPE_DEFAULTS, from: PagedSwipeState = STARTED): PagedSwipeState[] {
  const states: PagedSwipeState[] = [];
  let s = from;
  for (const e of events) {
    s = pagedSwipeReducer(s, e, config);
    states.push(s);
  }
  return states;
}
const last = <T,>(xs: ReadonlyArray<T>): T => xs[xs.length - 1]!;
const ruleOf = (config: PagedSwipeConfig): Partial<ReleaseRule> => ({ lookback: config.releaseWindow, rest: config.flickRest ?? 100 });
const NO_MODS = { shift: false, ctrl: false, alt: false, meta: false };

/** A finger's path or a wheel run, with give-way events, same-sample and behind stamps, and odd values sprinkled in. */
function events(random: () => number): PagedSwipeInput[] {
  const out: PagedSwipeInput[] = [];
  let t = random() * 1000;
  if (random() < 0.7) {
    let x = 200 + random() * 400;
    out.push({ type: "touch-start", x, y: 300, t });
    const moves = 2 + Math.floor(random() * 25);
    for (let i = 0; i < moves; i += 1) {
      const r = random();
      t += r < 0.1 ? random() * 0.9 : r < 0.15 ? -random() * 30 : 2 + random() * 22;
      x += (random() - 0.6) * 60;
      const odd = random();
      out.push({ type: "touch-move", x: odd < 0.03 ? Number.NaN : x, y: 300 + (random() - 0.5) * 6, t: odd > 0.97 ? Number.NaN : t });
      const extra = random();
      if (extra < 0.02) out.push({ type: "block", on: true });
      else if (extra < 0.04) out.push({ type: "scrolled", t });
      else if (extra < 0.05) out.push({ type: "cancel" });
    }
    t += random() < 0.3 ? 80 + random() * 80 : random() * 40;
    out.push({ type: "touch-end", t });
  } else {
    const samples = 1 + Math.floor(random() * 20);
    for (let i = 0; i < samples; i += 1) {
      t += random() < 0.1 ? random() * 0.9 : 1 + random() * 20;
      out.push({ type: "wheel", dx: (random() - 0.3) * 40, dy: (random() - 0.5) * 4, t, modifiers: NO_MODS });
    }
    t += 120 + random() * 30;
    out.push({ type: "tick", t });
  }
  out.push({ type: "settled" }, { type: "tick", t: t + 400 }, { type: "block", on: false });
  return out;
}

function configs(random: () => number): PagedSwipeConfig {
  const windows = [undefined, 50, 30, 120, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2000];
  const rests = [undefined, 100, 40, 200];
  return {
    ...PAGED_SWIPE_DEFAULTS,
    releaseWindow: windows[Math.floor(random() * windows.length)],
    flickRest: rests[Math.floor(random() * rests.length)],
    band: random() < 0.5,
  };
}

describe("the paged swipe's release velocity", () => {
  it("property: the state's field is the estimator on the state's own samples, on every way in that measures", () => {
    const random = rng(61_710);
    let measured = 0;
    for (let i = 0; i < 600; i += 1) {
      const config = configs(random);
      const states = run(events(random), config);
      states.forEach((s, k) => {
        if (s.phase !== "settling" || states[k - 1]?.phase !== "tracking") return;
        expect(s.samples).toBeDefined();
        expect(Number.isFinite(s.releaseVelocity)).toBe(true);
        if (s.samples!.length > 0) {
          measured += 1;
          expect(s.releaseVelocity).toBe(releaseVelocity(s.samples!, s.ended, ruleOf(config)));
        } else expect(s.releaseVelocity).toBe(0);
      });
    }
    expect(measured).toBeGreaterThan(100);
  });

  it("every way into tracking records its first sample", () => {
    // A wheel sample of `threshold` or more, straight from idle.
    const straight = run([
      { type: "wheel", dx: 30, dy: 0, t: 0, modifiers: NO_MODS },
      { type: "wheel", dx: 10, dy: 0, t: 10, modifiers: NO_MODS },
    ]);
    expect(straight[0]).toMatchObject({ phase: "tracking", samples: [{ t: 0, travel: 30 }] });
    expect(last(straight)).toMatchObject({ phase: "tracking", samples: [{ t: 0, travel: 30 }, { t: 10, travel: 40 }] });
    // An armed wheel run crossing the threshold.
    const armedWheel = run([
      { type: "wheel", dx: 10, dy: 0, t: 0, modifiers: NO_MODS },
      { type: "wheel", dx: 20, dy: 0, t: 8, modifiers: NO_MODS },
    ]);
    expect(last(armedWheel)).toMatchObject({ phase: "tracking", samples: [{ t: 8, travel: 30 }] });
    // An armed finger crossing it.
    const armedFinger = run([
      { type: "touch-start", x: 500, y: 0, t: 0 },
      { type: "touch-move", x: 470, y: 0, t: 10 },
      { type: "touch-move", x: 440, y: 0, t: 20 },
      { type: "touch-end", t: 22 },
    ]);
    expect(armedFinger[1]).toMatchObject({ phase: "tracking", samples: [{ t: 10, travel: 30 }] });
    expect(last(armedFinger)).toMatchObject({ phase: "settling", releaseVelocity: 30 / 16 });
  });

  it("a wheel run records too: 0 at the default timings, its speed when `flickRest` is above `idle`", () => {
    const wheel: PagedSwipeInput[] = [
      { type: "wheel", dx: 30, dy: 0, t: 0, modifiers: NO_MODS },
      { type: "wheel", dx: 10, dy: 0, t: 10, modifiers: NO_MODS },
      { type: "tick", t: 130 },
    ];
    expect(last(run(wheel))).toMatchObject({ phase: "settling", releaseVelocity: 0 });
    expect(last(run(wheel, { ...PAGED_SWIPE_DEFAULTS, flickRest: 200 }))).toMatchObject({ phase: "settling", releaseVelocity: 10 / 16 });
  });

  it("with `flickRest: Infinity` no wait is a rest, for the release velocity as for the commit", () => {
    const lateLift: PagedSwipeInput[] = [
      { type: "touch-start", x: 500, y: 0, t: 0 },
      { type: "touch-move", x: 470, y: 0, t: 10 },
      { type: "touch-move", x: 440, y: 0, t: 26 },
      { type: "touch-end", t: 5026 },
    ];
    expect(last(run(lateLift, { ...PAGED_SWIPE_DEFAULTS, flickRest: Number.POSITIVE_INFINITY }))).toMatchObject({ phase: "settling", releaseVelocity: 30 / 16 });
    expect(last(run(lateLift))).toMatchObject({ phase: "settling", releaseVelocity: 0 });
  });

  it("a give-way carries 0 and no samples, however fast the swipe was; idle, armed and lockout carry neither field", () => {
    const fast: PagedSwipeInput[] = [
      { type: "touch-start", x: 500, y: 0, t: 0 },
      { type: "touch-move", x: 460, y: 0, t: 8 },
      { type: "touch-move", x: 400, y: 0, t: 16 },
      { type: "touch-move", x: 330, y: 0, t: 24 },
    ];
    for (const giveWay of [{ type: "block", on: true }, { type: "scrolled", t: 25 }, { type: "cancel" }] as const) {
      expect(last(run([...fast, giveWay]))).toMatchObject({ phase: "settling", releaseVelocity: 0, samples: [] });
    }
    const lifted = run([...fast, { type: "touch-end", t: 25 }, { type: "settled" }, { type: "tick", t: 1000 }]);
    // Tracked from the move at 8 ms (travel 40) to 24 ms (travel 170): 130 px over 16 ms.
    expect(lifted[4]).toMatchObject({ phase: "settling", releaseVelocity: 130 / 16 });
    for (const s of [STARTED, run(fast.slice(0, 1))[0]!, lifted[5]!, lifted[6]!]) {
      expect(["idle", "armed", "lockout"]).toContain(s.phase);
      expect("releaseVelocity" in s).toBe(false);
      expect("samples" in s).toBe(false);
    }
  });

  it("a move that is not a finite number, or stamped behind, is not recorded", () => {
    const states = run([
      { type: "touch-start", x: 500, y: 0, t: 0 },
      { type: "touch-move", x: 460, y: 0, t: 10 },
      { type: "touch-move", x: 450, y: 0, t: Number.NaN },
      { type: "touch-move", x: 440, y: 0, t: 5 },
      { type: "touch-move", x: 430, y: 0, t: 26 },
      { type: "touch-end", t: 27 },
    ]);
    expect(last(states)).toMatchObject({ phase: "settling", samples: [{ t: 10, travel: 40 }, { t: 26, travel: 70 }], releaseVelocity: 30 / 16 });
  });

  it("a tracking state written by hand counts its own `{ last, travel }` as its first sample", () => {
    const tracking: PagedSwipeState = {
      phase: "tracking",
      context: CONTEXT,
      held: CONTEXT,
      input: "touch",
      origin: { x: 500, y: 0 },
      travel: 30,
      last: 100,
      peak: 0,
      progress: 30 / 400,
      target: "next",
    };
    const states = run([{ type: "touch-move", x: 460, y: 0, t: 116 }, { type: "touch-end", t: 117 }], PAGED_SWIPE_DEFAULTS, tracking);
    expect(states[0]).toMatchObject({ samples: [{ t: 100, travel: 30 }, { t: 116, travel: 40 }] });
    expect(last(states)).toMatchObject({ releaseVelocity: 10 / 16 });
  });

  it("guard: the samples never hold more than 64, nor any older than the window before the newest", () => {
    const random = rng(61_711);
    for (let i = 0; i < 400; i += 1) {
      const config = configs(random);
      const w = config.releaseWindow;
      const window = w !== undefined && w > 0 ? Math.min(w, 1000) : 50;
      for (const s of run(events(random), config)) {
        if (s.phase !== "tracking" && s.phase !== "settling") continue;
        const samples = s.samples ?? [];
        expect(samples.length).toBeLessThanOrEqual(64);
        const newest = samples[samples.length - 1];
        for (const x of samples) expect(newest!.t - x.t).toBeLessThanOrEqual(window);
      }
    }
    // A 1 kHz wheel run over a 1000 ms window keeps the newest 64.
    const fast: PagedSwipeInput[] = [];
    for (let k = 0; k < 120; k += 1) fast.push({ type: "wheel", dx: 30, dy: 0, t: k, modifiers: NO_MODS });
    const tracking = last(run(fast, { ...PAGED_SWIPE_DEFAULTS, releaseWindow: 1000 }));
    expect(tracking.phase === "tracking" ? tracking.samples?.map((s) => s.t) : null).toEqual(Array.from({ length: 64 }, (_, k) => 56 + k));
  });

  it("guard: with the release fields left out, every state is the 26.11.64 reducer's", () => {
    const strip = (s: PagedSwipeState): object => {
      const { samples: _samples, releaseVelocity: _velocity, ...rest } = s as PagedSwipeState & { samples?: unknown; releaseVelocity?: unknown };
      return rest;
    };
    const random = rng(61_712);
    for (let i = 0; i < 600; i += 1) {
      const config = configs(random);
      let now: PagedSwipeState = STARTED;
      let before: ReturnType<typeof legacyReducer> = STARTED as ReturnType<typeof legacyReducer>;
      for (const e of events(random)) {
        now = pagedSwipeReducer(now, e, config);
        before = legacyReducer(before, e as Parameters<typeof legacyReducer>[1], config as LegacyConfig);
        expect(strip(now)).toEqual(before);
      }
    }
  });
});

// The wrong versions: each must fail at least one property above.
const MUTANTS: Record<string, Estimator> = {
  "returns 0": () => 0,
  "the newest step only": (samples, endedAt, rule = {}) => {
    const kept = counted(samples, true);
    const b = kept[kept.length - 1];
    const a = kept[kept.length - 2];
    if (a === undefined || b === undefined || endedAt - b.t > (rule.rest ?? 100) || endedAt < b.t) return 0;
    return (b.travel - a.travel) / (b.t - a.t);
  },
  "the average over the whole swipe": (samples, endedAt, rule = {}) => reference(RULE_WORDS)(samples, endedAt, { ...rule, lookback: Number.MAX_VALUE }),
  "the peak step in the window": (samples, endedAt, rule = {}) => {
    const kept = counted(samples, true);
    const b = kept[kept.length - 1];
    if (b === undefined || endedAt - b.t > (rule.rest ?? 100) || endedAt < b.t) return 0;
    const recent = kept.filter((s) => b.t - s.t <= (rule.lookback ?? 50));
    let peak = 0;
    for (let i = 1; i < recent.length; i += 1) {
      const v = (recent[i]!.travel - recent[i - 1]!.travel) / (recent[i]!.t - recent[i - 1]!.t);
      if (Math.abs(v) > Math.abs(peak)) peak = v;
    }
    return peak;
  },
  "no minimum span": reference({ ...RULE_WORDS, minSpan: 0 }),
  "no same-sample rule": reference({ ...RULE_WORDS, same: false }),
  "the window's edge left out": reference({ ...RULE_WORDS, inclusive: false }),
  "no rest rule": reference({ ...RULE_WORDS, rest: false }),
  "a window above 1000 ms": reference({ ...RULE_WORDS, lookbackMax: Number.POSITIVE_INFINITY }),
  "no cap on the samples read": reference({ ...RULE_WORDS, samplesMax: Number.POSITIVE_INFINITY }),
  "an infinite rest read as the default": reference({ ...RULE_WORDS, infiniteRest: false }),
};

describe("mutants", () => {
  for (const [name, mutant] of Object.entries(MUTANTS)) {
    it(`"${name}" fails at least one property`, () => {
      const failed = Object.entries(PROPERTIES).filter(([, property]) => property(mutant) !== null);
      expect(failed.length).toBeGreaterThan(0);
    });
  }
});
