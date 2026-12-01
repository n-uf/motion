/**
 * A settle kept within a range (`within`): a speed set away from the target is lowered just enough for the value to stop
 * before the bound. The properties run on the settle and on a reference written from the rule's words; the `mutants`
 * block switches parts of the reference off and expects each wrong version to fail at least one property.
 */
import { describe, expect, it } from "vitest";
import { createFakeClock, createFrameLoop } from "../src/clock";
import { PAGED_SWIPE_DEFAULTS, PAGED_SWIPE_IDLE, pagedSwipeReducer, type PagedSwipeInput, type PagedSwipeState } from "../src/gestures";
import type { Rect } from "../src/shapes";
import { createSettle, settleValue, type SettleConfig } from "../src/values";
import { criticalStep } from "../src/values/step";
import { createSettle as createSettleBefore } from "./legacy/settle-26.11.64";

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

/** What the properties drive: a settle over one number. */
interface Scalar {
  setTarget(target: number): void;
  setVelocity(velocity: number): void;
  configure(config: SettleConfig<number>): void;
  step(dt: number): boolean;
  readonly value: number;
  readonly velocity: number;
  readonly settled: boolean;
}
type Factory = (initial: number, config: SettleConfig<number>) => Scalar;

/** How far from its target a settle `a` from it, moving away at `speed`, gets: the peak of (a + k·t)·e^(−ω·t). */
function reachOf(a: number, speed: number, omega: number): number {
  const k = speed + omega * a;
  if (k <= 0) return a;
  // Divided in this order so a huge speed doesn't overflow ω·k.
  const peakTime = speed / k / omega;
  return (a + k * peakTime) * Math.exp(-omega * peakTime);
}

interface Parts {
  /** The range is read at all. */
  readonly range: boolean;
  /** Every speed away is lowered to 0, whatever the room. */
  readonly zeroAway: boolean;
  /** The margin under the room. */
  readonly margin: boolean;
  /** The bound is the one on the velocity's side (else on the displacement's). */
  readonly sideByVelocity: boolean;
  /** `configure` applies the rule again. */
  readonly reapply: boolean;
  /** A velocity that is not a finite number is 0. */
  readonly finite: boolean;
  /** The bisection starts from the most any speed could keep, ω·e·room (else from the speed itself). */
  readonly tightBracket: boolean;
  /** A speed lowered to nothing is a plain 0 (else −0 for a negative one). */
  readonly plainZero: boolean;
}

const THE_RULE: Parts = { range: true, zeroAway: false, margin: true, sideByVelocity: true, reapply: true, finite: true, tightBracket: true, plainZero: true };

/** The settle over a number, written from the docs' words (sharing only the exact step with the source). */
class Reference implements Scalar {
  value: number;
  velocity = 0;
  settled = true;
  private goal: number;
  private omega: number;
  private restDelta: number;
  private range: { min: number; max: number } | null;
  private readonly out = new Float64Array(2);
  private readonly parts: Parts;

  constructor(initial: number, config: SettleConfig<number>, parts: Parts) {
    this.parts = parts;
    this.value = this.goal = initial;
    this.omega = config.omega ?? 25;
    this.restDelta = config.restDelta ?? 0.1;
    this.range = config.within ?? null;
  }

  private rule(given: number): number {
    let v = given;
    if (this.parts.finite && !Number.isFinite(v)) v = 0;
    if (v === 0) return 0;
    const d = this.value - this.goal;
    if (d !== 0 && d * v < 0) {
      const limit = -this.omega * d;
      return Math.abs(v) > Math.abs(limit) ? limit : v;
    }
    const range = this.range;
    if (!this.parts.range || range === null) return v;
    if (this.parts.zeroAway) return 0;
    const up = this.parts.sideByVelocity ? v > 0 : d > 0;
    const bound = up ? range.max : range.min;
    const room = Math.max(0, up ? bound - this.goal : this.goal - bound);
    if (room === Infinity) return v;
    const inside = this.parts.margin ? room - 1e-9 * room : room;
    const a = Math.abs(d);
    const none = this.parts.plainZero ? 0 : Math.sign(v) * 0;
    if (a >= inside) return none;
    if (reachOf(a, Math.abs(v), this.omega) <= inside) return v;
    let low = 0;
    let high = this.parts.tightBracket ? Math.min(Math.abs(v), this.omega * Math.E * inside) : Math.abs(v);
    for (let k = 0; k < 60; k += 1) {
      const mid = (low + high) / 2;
      if (reachOf(a, mid, this.omega) <= inside) low = mid;
      else high = mid;
    }
    return low === 0 ? none : Math.sign(v) * low;
  }

  private update(): void {
    this.settled = this.value === this.goal && this.velocity === 0;
  }

  setTarget(target: number): void {
    this.goal = target;
    const d = this.value - target;
    this.velocity = d === 0 ? 0 : -this.omega * d;
    this.update();
  }

  setVelocity(velocity: number): void {
    this.velocity = this.rule(velocity);
    this.update();
  }

  configure(config: SettleConfig<number>): void {
    if (config.omega !== undefined) this.omega = config.omega;
    if (config.restDelta !== undefined) this.restDelta = config.restDelta;
    if (config.within !== undefined) this.range = config.within;
    if (this.parts.reapply) this.velocity = this.rule(this.velocity);
  }

  step(dt: number): boolean {
    if (this.settled) return false;
    if (!(dt > 0)) return true;
    const t = dt / 1000;
    criticalStep(this.omega, Math.exp(-this.omega * t), this.value - this.goal, this.velocity, t, this.out);
    this.value = this.goal + this.out[0]!;
    this.velocity = this.out[1]!;
    const near = Math.max(this.restDelta, 4 * Number.EPSILON * Math.abs(this.goal));
    const restSpeed = this.omega * this.restDelta * 1.000001;
    if (!(Math.abs(this.out[0]!) > near || Math.abs(this.out[1]!) > Math.max(restSpeed, this.omega * near))) {
      this.value = this.goal;
      this.velocity = 0;
      this.settled = true;
    }
    return !this.settled;
  }
}

const reference =
  (parts: Parts): Factory =>
  (initial, config) =>
    new Reference(initial, config, parts);
const real: Factory = (initial, config) => createSettle(initial, config);

/** A random case: a range (zero width one time in ten), a start and a target inside, a speed mostly away. */
interface Case {
  readonly omega: number;
  readonly min: number;
  readonly max: number;
  readonly from: number;
  readonly target: number;
  readonly velocity: number;
}

function caseOf(random: () => number): Case {
  const omega = 5 + random() * 55;
  const width = random() < 0.1 ? 0 : 1 + random() * 2000;
  const min = (random() - 0.5) * 2000;
  const max = min + width;
  const target = min + random() * width;
  const from = random() < 0.2 ? target : min + random() * width;
  const away = from === target ? (random() < 0.5 ? 1 : -1) : Math.sign(from - target);
  const sign = random() < 0.85 ? away : -away;
  return { omega, min, max, from, target, velocity: sign * Math.sqrt(random()) * 20_000 };
}

function started(factory: Factory, c: Case, ranged = true): Scalar {
  const s = factory(c.from, ranged ? { omega: c.omega, within: { min: c.min, max: c.max } } : { omega: c.omega });
  s.setTarget(c.target);
  s.setVelocity(c.velocity);
  return s;
}

/** Steps `s` with the frame lengths `steps` gives until it rests (at most 2000 frames); every value on the way. */
function runOf(s: Scalar, steps: () => number): number[] {
  const seen: number[] = [s.value];
  for (let k = 0; k < 2000 && s.step(steps()); k += 1) seen.push(s.value);
  seen.push(s.value);
  return seen;
}

/** Whether a speed set away from the target would take the value past the bound without the range. */
function wouldLeave(c: Case): boolean {
  const d = c.from - c.target;
  const away = d === 0 ? c.velocity !== 0 : d * c.velocity > 0;
  if (!away) return false;
  const room = c.velocity > 0 ? c.max - c.target : c.target - c.min;
  return reachOf(Math.abs(d), Math.abs(c.velocity), c.omega) > room;
}

type Property = (factory: Factory) => string | null;

const close = (a: number, b: number, rel: number): boolean => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

const PROPERTIES: Record<string, Property> = {
  "every value stays inside, at any frame step and at the peak": (factory) => {
    const random = rng(61_801);
    let leaving = 0;
    for (let i = 0; i < 400; i += 1) {
      const c = caseOf(random);
      if (wouldLeave(c)) leaving += 1;
      const steps = i % 4 === 0 ? () => 1000 : () => 1 + random() * 49;
      for (const v of runOf(started(factory, c), steps)) {
        if (!(v >= c.min && v <= c.max)) return `case ${i}: ${v} outside ${c.min}…${c.max}`;
      }
    }
    if (leaving < 400 / 3) return `only ${leaving} cases would leave the range`;
    // The peak frame: the only place the rounding shows.
    for (let i = 0; i < 6000; i += 1) {
      const c = caseOf(random);
      const probe = started(factory, c);
      const v = Math.abs(probe.velocity);
      if (v === 0 || v >= Math.abs(c.velocity)) continue;
      const a = Math.abs(c.from - c.target);
      const peakTime = v / (c.omega * (v + c.omega * a));
      for (const t of [peakTime, peakTime - 1e-9, peakTime + 1e-9]) {
        const s = started(factory, c);
        s.step(t * 1000);
        if (!(s.value >= c.min && s.value <= c.max)) return `peak case ${i}: ${s.value} outside ${c.min}…${c.max}`;
      }
    }
    return null;
  },
  "a speed is lowered just enough; one that fits moves and rests as without a range": (factory) => {
    const random = rng(61_802);
    let lowered = 0;
    for (let i = 0; i < 400; i += 1) {
      const c = caseOf(random);
      const s = started(factory, c);
      const d = Math.abs(c.from - c.target);
      if (Math.abs(s.velocity) < Math.abs(started(real, c, false).velocity)) {
        if (s.velocity === 0 || d > 0.9 * (c.max - c.min) || c.max === c.min) continue;
        lowered += 1;
        const room = s.velocity > 0 ? c.max - c.target : c.target - c.min;
        const gap = room - reachOf(d, Math.abs(s.velocity), c.omega);
        if (!(gap >= 0 && gap <= 1e-6 * Math.max(1, c.max - c.min))) return `case ${i}: stops ${gap} short of the bound`;
      } else {
        const frames: number[] = [];
        const free = started(real, c, false);
        const a = runOf(s, () => {
          const dt = 1 + random() * 30;
          frames.push(dt);
          return dt;
        });
        let k = 0;
        const b = runOf(free, () => frames[k++] ?? 16);
        if (a.length !== b.length || a.some((x, j) => x !== b[j])) return `case ${i}: a speed that fits moved otherwise`;
      }
    }
    return lowered > 50 ? null : `only ${lowered} lowered cases`;
  },
  "outside: toward is untouched, away is 0, a target outside is reached": (factory) => {
    const random = rng(61_803);
    for (let i = 0; i < 300; i += 1) {
      const min = (random() - 0.5) * 1000;
      const max = min + random() * 500;
      const above = random() < 0.5;
      const from = above ? max + 1 + random() * 400 : min - 1 - random() * 400;
      const target = min + random() * (max - min);
      const toward = (above ? -1 : 1) * random() * 5000;
      const s = factory(from, { within: { min, max } });
      s.setTarget(target);
      s.setVelocity(toward);
      const free = createSettle(from);
      free.setTarget(target);
      free.setVelocity(toward);
      if (s.velocity !== free.velocity) return `case ${i}: a speed toward the target changed`;
      s.setVelocity(-toward || 1);
      if (s.velocity !== 0) return `case ${i}: a speed away from outside is ${s.velocity}`;
      // A target outside, beyond the value: reached; a speed away from it (past the bound already) is 0.
      const out = factory((min + max) / 2, { within: { min, max } });
      const beyond = above ? max + 10 + random() * 300 : min - 10 - random() * 300;
      out.setTarget(beyond);
      runOf(out, () => 16);
      if (out.value !== beyond) return `case ${i}: a target outside was not reached`;
      const past = factory(beyond + (above ? 50 : -50), { within: { min, max } });
      past.setTarget(beyond);
      past.setVelocity(above ? 500 : -500);
      if (past.velocity !== 0) return `case ${i}: a negative room kept ${past.velocity}`;
    }
    return null;
  },
  "configure applies the rule again; clearing the range gives back nothing": (factory) => {
    const random = rng(61_804);
    for (let i = 0; i < 300; i += 1) {
      const omega = 10 + random() * 50;
      const target = (random() - 0.5) * 1000;
      const room = 20 + random() * 500;
      const a = room * 0.3 * random();
      // A speed whose reach is 0.9 of the room: it fits, and a slower tempo would take it past.
      let low = 0;
      let high = 1e7;
      for (let k = 0; k < 80; k += 1) {
        const mid = (low + high) / 2;
        if (reachOf(a, mid, omega) <= 0.9 * room) low = mid;
        else high = mid;
      }
      const within = { min: target - 1e6, max: target + room };
      const s = factory(target + a, { omega, within });
      s.setTarget(target);
      s.setVelocity(low);
      s.configure({ omega: omega / 3 });
      for (const v of runOf(s, () => 1 + random() * 20)) if (v > within.max) return `case ${i}: a slower tempo took it to ${v}`;
      const t = factory(target + a, { omega, within });
      t.setTarget(target);
      t.setVelocity(low);
      t.configure({ within: { min: within.min, max: target + room / 2 } });
      for (const v of runOf(t, () => 1 + random() * 20)) if (v > target + room / 2) return `case ${i}: a narrower range was left`;
      const u = factory(target + a, { omega, within: { min: within.min, max: target + room / 4 } });
      u.setTarget(target);
      u.setVelocity(low);
      const cut = u.velocity;
      u.configure({ within: null });
      if (u.velocity !== cut) return `case ${i}: clearing the range changed the speed to ${u.velocity}`;
    }
    return null;
  },
  "a velocity that is not a finite number is 0": (factory) => {
    for (const v of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const within of [null, { min: -100, max: 100 }]) {
        for (const from of [-50, 0, 50]) {
          const s = factory(from, { within });
          s.setTarget(0);
          s.setVelocity(v);
          if (s.velocity !== 0) return `${v} from ${from}: ${s.velocity}`;
          if (runOf(s, () => 16).some((x) => !Number.isFinite(x))) return `${v} from ${from}: a value not a number`;
        }
      }
    }
    return null;
  },
  "the rule never raises a speed or turns it, and twice is once": (factory) => {
    const random = rng(61_805);
    for (let i = 0; i < 1000; i += 1) {
      const c = caseOf(random);
      const s = factory(c.from + (random() < 0.2 ? (random() - 0.5) * 4000 : 0), { omega: c.omega, within: { min: c.min, max: c.max } });
      s.setTarget(c.target);
      s.setVelocity(c.velocity);
      const once = s.velocity;
      if (once !== 0 && Math.sign(once) !== Math.sign(c.velocity)) return `case ${i}: turned`;
      if (Math.abs(once) > Math.abs(c.velocity)) return `case ${i}: raised`;
      s.setVelocity(once);
      if (s.velocity !== once) return `case ${i}: twice ${s.velocity}, once ${once}`;
    }
    return null;
  },
  "more room never gives a lower speed": (factory) => {
    const random = rng(61_806);
    for (let i = 0; i < 200; i += 1) {
      const omega = 5 + random() * 55;
      const target = (random() - 0.5) * 1000;
      const a = random() * 200;
      const v = random() * 20_000;
      let before = 0;
      for (let room = 0; room < 3000; room += 7 + random() * 40) {
        const s = factory(target + a, { omega, within: { min: target - 1e6, max: target + room } });
        s.setTarget(target);
        s.setVelocity(v);
        if (s.velocity < before) return `case ${i}: room ${room} gives ${s.velocity} after ${before}`;
        before = s.velocity;
      }
    }
    return null;
  },
  "an open side is no side for speeds toward it; the closed side still lowers": (factory) => {
    const random = rng(61_807);
    for (let i = 0; i < 300; i += 1) {
      const c = caseOf(random);
      const up = factory(c.from, { omega: c.omega, within: { min: c.min, max: Number.POSITIVE_INFINITY } });
      const free = factory(c.from, { omega: c.omega });
      for (const s of [up, free]) {
        s.setTarget(c.target);
        s.setVelocity(Math.abs(c.velocity));
      }
      if (up.velocity !== free.velocity) return `case ${i}: the open side lowered ${free.velocity} to ${up.velocity}`;
    }
    const one = factory(0, { omega: 25, within: { min: -10, max: Number.POSITIVE_INFINITY } });
    one.setTarget(0);
    one.setVelocity(-20_000);
    return one.velocity < 0 && one.velocity > -20_000 ? null : `the closed side kept ${one.velocity}`;
  },
  // A guard: far from 0 the float steps are coarse, and a billionth of the room still keeps the peak inside.
  "far from 0 with little room, still inside at the peak": (factory) => {
    const random = rng(61_808);
    for (let i = 0; i < 6000; i += 1) {
      const target = (random() < 0.5 ? -1 : 1) * 10 ** (7 + random() * 2);
      const room = 0.3 + random() * 30;
      const omega = 5 + random() * 55;
      const c: Case = { omega, min: target - room * random(), max: target + room, target, from: target + (random() < 0.3 ? 0 : room * 0.5 * random()), velocity: 1000 + random() * 1e5 };
      const probe = started(factory, c);
      const v = Math.abs(probe.velocity);
      if (v === 0 || v >= c.velocity) continue;
      const a = Math.abs(c.from - c.target);
      const peakTime = v / (omega * (v + omega * a));
      for (const t of [peakTime, peakTime - 1e-9, peakTime + 1e-9]) {
        const s = started(factory, c);
        s.step(t * 1000);
        if (!(s.value >= c.min && s.value <= c.max)) return `case ${i}: ${s.value} outside ${c.min}…${c.max}`;
      }
    }
    return null;
  },
  "a huge speed is lowered as far as any speed that doesn't fit": (factory) => {
    const random = rng(61_809);
    for (let i = 0; i < 300; i += 1) {
      const omega = 5 + random() * 55;
      const target = (random() - 0.5) * 1000;
      const room = 1 + random() * 1000;
      const a = room * 0.8 * random();
      const kept = (speed: number): number => {
        const s = factory(target + a, { omega, within: { min: target - 1e6, max: target + room } });
        s.setTarget(target);
        s.setVelocity(speed);
        return s.velocity;
      };
      const large = kept(omega * Math.E * room * 4);
      for (const huge of [1e20, 1e30, Number.MAX_VALUE / 4]) {
        if (!close(kept(huge), large, 1e-9)) return `case ${i}: ${huge} kept ${kept(huge)}, a large speed ${large}`;
      }
    }
    return null;
  },
  "a speed lowered to nothing is a plain 0": (factory) => {
    const flat = factory(5, { within: { min: 5, max: 5 } });
    flat.setTarget(5);
    flat.setVelocity(-300);
    const atBound = factory(-10, { within: { min: -10, max: 0 } });
    atBound.setTarget(0);
    atBound.setVelocity(-300);
    return Object.is(flat.velocity, 0) && Object.is(atBound.velocity, 0) ? null : `${Object.is(flat.velocity, -0) ? "-0" : flat.velocity}, ${Object.is(atBound.velocity, -0) ? "-0" : atBound.velocity}`;
  },
};

describe("a settle within a range", () => {
  for (const [name, property] of Object.entries(PROPERTIES)) {
    it(`property: ${name}`, () => {
      expect(property(real)).toBeNull();
    });
  }

  it("property: the settle moves as the rule's words say (the reference), frame by frame", () => {
    const random = rng(61_810);
    for (let i = 0; i < 300; i += 1) {
      const c = caseOf(random);
      const frames: number[] = [];
      const a = runOf(started(real, c), () => {
        const dt = 1 + random() * 40;
        frames.push(dt);
        return dt;
      });
      let k = 0;
      const b = runOf(started(reference(THE_RULE), c), () => frames[k++] ?? 16);
      // The reference works the reach out by another (equal) formula, so the lowered speed can differ in its last bits.
      expect(a.length).toBe(b.length);
      a.forEach((x, j) => expect(Math.abs(x - b[j]!)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(x))));
    }
  });

  it("property: per component, each axis keeps to its own range", () => {
    const random = rng(61_811);
    for (let i = 0; i < 200; i += 1) {
      const cases = [caseOf(random), caseOf(random), caseOf(random), caseOf(random)];
      const rect = (pick: (c: Case) => number): Rect => ({ x: pick(cases[0]!), y: pick(cases[1]!), width: pick(cases[2]!), height: pick(cases[3]!) });
      const s = createSettle(rect((c) => c.from), { omega: 25, within: { min: rect((c) => c.min), max: rect((c) => c.max) } });
      s.setTarget(rect((c) => c.target));
      s.setVelocity(rect((c) => c.velocity));
      for (let k = 0; k < 400 && s.step(1 + random() * 30); k += 1) {
        const value = s.value;
        const parts = [value.x, value.y, value.width, value.height];
        parts.forEach((x, j) => {
          expect(x).toBeGreaterThanOrEqual(cases[j]!.min);
          expect(x).toBeLessThanOrEqual(cases[j]!.max);
        });
      }
    }
  });

  it("through a value: the velocity given to `set` is lowered, and it stays inside to rest", () => {
    const clock = createFakeClock();
    const loop = createFrameLoop({ clock });
    // 100 px from its target, thrown away at 20 000 px/s: it would go on to about −370.
    const value = settleValue(loop, -100, { within: { min: -200, max: 0 } });
    value.set(0, { velocity: -20_000 });
    expect(value.velocity).toBeLessThan(0);
    expect(value.velocity).toBeGreaterThan(-20_000);
    expect(value.animator.within).toEqual({ min: -200, max: 0 });
    let frames = 0;
    while (loop.active && frames < 500) {
      clock.frame();
      frames += 1;
      expect(value.value).toBeGreaterThanOrEqual(-200);
      expect(value.value).toBeLessThanOrEqual(0);
    }
    expect(value.value).toBe(0);
  });

  it("guard: under reduced motion `set` goes to the target at once, at rest", () => {
    const clock = createFakeClock();
    const loop = createFrameLoop({ clock });
    const value = settleValue(loop, -100, { within: { min: -400, max: 0 }, reducedMotion: true });
    value.set(50, { velocity: -20_000 });
    expect(value.value).toBe(50);
    expect(value.velocity).toBe(0);
  });

  it("an invalid range throws and leaves the settle as it was", () => {
    const s = createSettle(5, { omega: 30, within: { min: 0, max: 10 } });
    s.setTarget(2);
    s.setVelocity(100);
    const before = { velocity: s.velocity, omega: s.omega, within: s.within };
    for (const within of [
      { min: 3, max: 1 },
      { min: Number.NaN, max: 1 },
      { min: 0, max: Number.NaN },
      { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY },
      { min: Number.NEGATIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    ]) {
      expect(() => s.configure({ omega: 10, within })).toThrow(RangeError);
      expect({ velocity: s.velocity, omega: s.omega, within: s.within }).toEqual(before);
      expect(() => createSettle(0, { within })).toThrow(RangeError);
    }
    expect(() => createSettle(0, { within: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } } as unknown as SettleConfig<number>["within"] })).toThrow(TypeError);
    expect(createSettle(0, { within: { min: 1, max: 1 } }).within).toEqual({ min: 1, max: 1 });
    s.configure({ within: null });
    expect(s.within).toBeNull();
  });

  it("guard: without a range, or with both sides open, it moves as the 26.11.64 settle for finite input", () => {
    const random = rng(61_812);
    for (let i = 0; i < 300; i += 1) {
      const from = (random() - 0.5) * 1000;
      const omega = 5 + random() * 55;
      const before = createSettleBefore(from, { omega });
      const plain = createSettle(from, { omega });
      const open = createSettle(from, { omega, within: { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY } });
      for (let k = 0; k < 40; k += 1) {
        const r = random();
        const x = (random() - 0.5) * 2000;
        for (const s of [before, plain, open]) {
          if (r < 0.25) s.setTarget(x);
          else if (r < 0.5) s.setVelocity(x * 10);
          else if (r < 0.55) s.configure({ omega: 5 + Math.abs(x) / 40 });
          else s.step(1 + Math.abs(x) / 40);
        }
        expect(plain.value).toBe(before.value);
        expect(plain.velocity).toBe(before.velocity);
        expect(open.value).toBe(before.value);
        expect(open.velocity).toBe(before.velocity);
      }
    }
  });
});

describe("the release velocity into a settle within a range", () => {
  const STARTED: PagedSwipeState = { ...PAGED_SWIPE_IDLE, context: { hasPrev: true, hasNext: true, size: 400, blocked: false, scrolledAt: null } };

  /** A finger's swipe: the settling state and the travel drawn when it ended. */
  function swipe(moves: ReadonlyArray<{ x: number; t: number }>, endAt: number): { end: PagedSwipeState; travel: number } {
    let s = pagedSwipeReducer(STARTED, { type: "touch-start", x: 300, y: 0, t: 0 }, PAGED_SWIPE_DEFAULTS);
    let travel = 0;
    for (const m of moves) {
      s = pagedSwipeReducer(s, { type: "touch-move", x: m.x, y: 0, t: m.t } satisfies PagedSwipeInput, PAGED_SWIPE_DEFAULTS);
      if (s.phase === "tracking") travel = s.travel;
    }
    return { end: pagedSwipeReducer(s, { type: "touch-end", t: endAt }, PAGED_SWIPE_DEFAULTS), travel };
  }

  it("property: a swipe's release velocity, × 1000 and drawn at −travel, keeps the page inside its range to rest", () => {
    const random = rng(61_820);
    let settled = 0;
    for (let i = 0; i < 300; i += 1) {
      const moves: { x: number; t: number }[] = [];
      let x = 300;
      let t = 0;
      for (let k = 0; k < 3 + Math.floor(random() * 12); k += 1) {
        t += 4 + random() * 16;
        x += (random() - 0.65) * 50;
        moves.push({ x, t });
      }
      const { end, travel } = swipe(moves, t + random() * 30);
      if (end.phase !== "settling") continue;
      settled += 1;
      const target = end.target === "next" ? -400 : end.target === "prev" ? 400 : 0;
      const clock = createFakeClock();
      const loop = createFrameLoop({ clock });
      const page = settleValue(loop, Math.max(-400, Math.min(400, -travel)), { within: { min: -400, max: 400 } });
      page.set(target, { velocity: -(end.releaseVelocity ?? 0) * 1000 });
      for (let k = 0; k < 1000 && loop.active; k += 1) {
        clock.frame();
        expect(Math.abs(page.value)).toBeLessThanOrEqual(400);
      }
      expect(page.value).toBe(target);
    }
    expect(settled).toBeGreaterThan(100);
  });

  it("the units: px per ms × 1000 is the value's px per second", () => {
    // 4 px every 8 ms towards `next`: 0.5 px/ms at the lift. The page is sent back to 0 here (whatever the outcome), so
    // the velocity points away from its target.
    const moves = Array.from({ length: 10 }, (_, k) => ({ x: 300 - 4 * (k + 1), t: 8 * (k + 1) }));
    const { end, travel } = swipe(moves, 81);
    expect(end).toMatchObject({ phase: "settling", releaseVelocity: 0.5 });
    const clock = createFakeClock();
    const loop = createFrameLoop({ clock });
    const page = settleValue(loop, -travel, { within: { min: -400, max: 400 } });
    page.set(0, { velocity: -(end.phase === "settling" ? (end.releaseVelocity ?? 0) : 0) * 1000 });
    clock.frame();
    // Moving away from 0 at 500 px/s, the first frame goes on past −travel; at 0.5 px/s it would already head back.
    expect(page.value).toBeLessThan(-travel);
  });
});

// The wrong versions: each must fail at least one property above. (A version that doesn't clamp a negative room at 0
// is the same rule: a value past the bound already gets 0 by the "at the bound or past it" line.)
const MUTANTS: Record<string, Factory> = {
  "the range ignored": reference({ ...THE_RULE, range: false }),
  "every speed away lowered to 0": reference({ ...THE_RULE, zeroAway: true }),
  "no margin under the room": reference({ ...THE_RULE, margin: false }),
  "the bound on the displacement's side": reference({ ...THE_RULE, sideByVelocity: false }),
  "configure doesn't apply the rule again": reference({ ...THE_RULE, reapply: false }),
  "no guard on a velocity that is not a finite number": reference({ ...THE_RULE, finite: false }),
  "the bisection starting from the speed itself": reference({ ...THE_RULE, tightBracket: false }),
  "−0 for a negative speed lowered to nothing": reference({ ...THE_RULE, plainZero: false }),
};

describe("mutants", () => {
  it("the reference with every part on passes every property", () => {
    for (const property of Object.values(PROPERTIES)) expect(property(reference(THE_RULE))).toBeNull();
  });
  for (const [name, mutant] of Object.entries(MUTANTS)) {
    it(`"${name}" fails at least one property`, () => {
      const failed = Object.entries(PROPERTIES).filter(([, property]) => property(mutant) !== null);
      expect(failed.length).toBeGreaterThan(0);
    });
  }
});
