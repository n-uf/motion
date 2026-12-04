import type { Animatable, Widen } from "../shapes";
import { makeValue, writeComponents } from "../shapes";
import type { Animator } from "./animator";
import { ComponentAnimator, criticalStep } from "./step";

/**
 * Tempos for {@link createSettle}, in 1/s: a settle covers 90 % of the way in
 * ln(10)/omega seconds and is within 1 % in twice that.
 *
 * - `calm` 20: 90 % in 115 ms, done in 230 ms.
 * - `default` 25: 90 % in 92 ms, done in 184 ms.
 * - `quick` 37: 90 % in 62 ms, done in 124 ms (a fast Hyprland setup).
 */
export const SETTLE_TEMPO = { calm: 20, default: 25, quick: 37 } as const;

/** The values a settle is kept between, per component, in the value's shape (see {@link SettleConfig.within}). */
export interface SettleRange<T> {
  readonly min: T;
  readonly max: T;
}

/**
 * Settings of {@link createSettle}. `T` is the value's shape (`SettleConfig<number>`, `SettleConfig<Rect>`); a plain
 * `SettleConfig` has no range, and passes to a settle of any shape.
 */
export interface SettleConfig<T = never> {
  /** The tempo in 1/s (see {@link SETTLE_TEMPO}). Higher is faster. Default 25. */
  readonly omega?: number;
  /** Distance from the target that counts as arrived. Default 0.1 (tuned for pixels). */
  readonly restDelta?: number;
  /**
   * Limits how far a set velocity can carry the value: with the value and the target inside `min`…`max`, the value
   * never leaves. It does not move the value or the target; a target outside is still reached.
   *
   * A velocity set away from the target (`setVelocity`, or a value's `set(target, { velocity })`) makes the value go
   * on, stop and come back; with a range, that speed is lowered just enough for the value to stop before the bound
   * (to 0 when the value already stands at it, or the range has no width). A speed toward the target, a new target and
   * the rest are as without one. Per component; a side may be `-Infinity` or `Infinity` (open). `null` clears it.
   * Under reduced motion a value goes to its target at once, inside or not. Clearing the range later doesn't give back
   * a speed it lowered. A `min` above `max`, a side that is NaN, a `min` of `Infinity` or a `max` of `-Infinity`
   * throw a `RangeError`, and the settle is left as it was.
   */
  readonly within?: SettleRange<T> | null;
}

/**
 * The one curve for things that move to a new place: a window's rect between
 * layout targets, a drawer, a camera. Fast at the start, gentle at the end,
 * and it never passes its target.
 *
 * It is a critically damped spring (stiffness omega², damping 2·omega) with
 * one rule on its velocity, per component:
 *
 * - **Launch.** On a new target, each component gets the velocity
 *   omega · distance toward it, from wherever it is drawn: standing still,
 *   moving toward it, or moving away (it turns at once rather than drifting
 *   further first). From there the spring follows `distance · e^(−omega·t)`
 *   exactly: most of the move happens at once, the rest eases in.
 * - **Clamp.** That speed is also the most it may have toward the target, so a
 *   velocity set by hand (`setVelocity`, a fling) toward the target is capped
 *   there instead of shooting past.
 * - **Carry.** A velocity set by hand away from the target is kept, and the
 *   value turns around; a critically damped spring turning around never
 *   crosses the target either. With a range ({@link SettleConfig.within}) it
 *   is lowered just enough for the value to stop before the bound on its side.
 * - **A velocity that is not a finite number** (NaN, ±Infinity, either way) is
 *   taken as 0.
 *
 * So after a new target every component goes straight from where it is drawn
 * to the target and never past it: no overshoot on position, no wobble on
 * size, whatever the retargets. A new target starts from the drawn value,
 * never from the old start.
 *
 * Holding (a pointer owns the value): call `jumpTo(value)` on each move. The
 * value sits exactly there, at rest; the next `setTarget` launches from it.
 */
export interface Settle<T> extends Animator<T> {
  /** The tempo in 1/s. */
  readonly omega: number;
  /** The range in force ({@link SettleConfig.within}), or null. */
  readonly within: SettleRange<T> | null;
  /**
   * Set the velocity, in units per second (a gesture's release velocity in px per ms is `* 1000`); a component moving
   * toward the target is clamped as in the launch rule, one moving away is kept or, with a range, lowered.
   */
  setVelocity(velocity: T): void;
  /** Change the tempo, rest distance or range mid-flight; the value and velocity carry on, re-clamped and re-lowered. */
  configure(config: SettleConfig<T>): void;
}

/** Defaults of {@link SettleConfig}. */
export const SETTLE_DEFAULTS = { omega: SETTLE_TEMPO.default, restDelta: 0.1 } as const;

function positive(name: string, value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`settle: ${name} must be a finite number > 0, got ${value}`);
  return value;
}

/** How far from its target a settle `a` (≥ 0) from it, moving away at `speed` (≥ 0), gets before it turns back. */
function reach(a: number, speed: number, omega: number): number {
  // d(t) = (a + k·t)·e^(−omega·t), k = speed + omega·a, peaks at t* = speed / (omega·k).
  const k = speed + omega * a;
  return k > 0 ? (k / omega) * Math.exp(-speed / k) : a;
}

/**
 * The speed a settle `a` (≥ 0) from its target keeps when it moves away at `speed` (≥ 0) with `room` (≥ 0, Infinity:
 * none) between the target and the bound on that side: `speed` when its reach fits, 0 when it already stands at the
 * bound or past it, else the largest speed whose reach is at most `room` less a margin (so the sampled values stay
 * inside despite rounding), by bisection (the reach grows steadily with the speed).
 *
 * The margin, a billionth of the room, covers every rounding: the step's own error is a few float steps of the distance,
 * the room (bound − target) is exact when the two lie close and a half float step of the room otherwise, and the drawn
 * value, target + distance, can't pass target + room = the bound while the distance stays under the room, since float
 * addition keeps order.
 */
function rangedSpeed(a: number, speed: number, room: number, omega: number): number {
  if (!(room < Infinity)) return speed;
  const inside = room - 1e-9 * room;
  if (a >= inside) return 0;
  if (reach(a, speed, omega) <= inside) return speed;
  // The reach grows with the distance too, so it is at least the reach from the target, speed / (omega·e): no speed
  // above omega·e·inside fits. Bisecting from there keeps a huge speed's answer as close as a small one's.
  let low = 0;
  let high = Math.min(speed, omega * Math.E * inside);
  for (let k = 0; k < 60; k += 1) {
    const mid = (low + high) / 2;
    if (reach(a, mid, omega) <= inside) low = mid;
    else high = mid;
  }
  return low;
}

/** A range's sides as components, checked: the error names what is wrong, and nothing is written on a throw. */
function readRange(settle: SettleAnimator, range: SettleRange<Animatable>): { min: Float64Array; max: Float64Array } {
  settle.check(range.min, "within's min");
  settle.check(range.max, "within's max");
  const min = new Float64Array(settle.x.length);
  const max = new Float64Array(settle.x.length);
  writeComponents(range.min, min);
  writeComponents(range.max, max);
  for (let i = 0; i < min.length; i++) {
    const lo = min[i]!;
    const hi = max[i]!;
    if (Number.isNaN(lo) || Number.isNaN(hi) || lo > hi || lo === Infinity || hi === -Infinity) {
      throw new RangeError(`settle: within needs min <= max, each a number, min below Infinity and max above -Infinity; got ${lo} and ${hi}`);
    }
  }
  return { min, max };
}

class SettleAnimator extends ComponentAnimator implements Settle<Animatable> {
  omega: number;
  restDelta: number;
  // One step's shared numbers (`begin`): e^(−omega·t) and the rest speed.
  private e = 1;
  private restSpeed = 0;
  private range: { min: Float64Array; max: Float64Array } | null = null;

  constructor(initial: Animatable, config: SettleConfig<Animatable>) {
    super(initial, "settle");
    this.omega = positive("omega", config.omega ?? SETTLE_DEFAULTS.omega);
    this.restDelta = positive("restDelta", config.restDelta ?? SETTLE_DEFAULTS.restDelta);
    if (config.within != null) this.range = readRange(this, config.within);
  }

  get within(): SettleRange<Animatable> | null {
    const range = this.range;
    return range === null ? null : { min: makeValue(this.layout, range.min), max: makeValue(this.layout, range.max) };
  }

  /** The launch/clamp/carry rule on component `i`: `launch` for a new target, else clamp or carry. */
  rule(i: number, launch: boolean): void {
    const d = this.x[i]! - this.goal[i]!;
    const limit = d === 0 ? 0 : -this.omega * d;
    if (launch) {
      this.v[i] = limit;
      return;
    }
    let v = this.v[i]!;
    if (!Number.isFinite(v)) this.v[i] = v = 0;
    if (v === 0) return;
    // Moving away from the target (d and v the same sign), or off it: carry, within the range if there is one.
    if (d === 0 || d * v > 0) {
      const range = this.range;
      if (range === null) return;
      const goal = this.goal[i]!;
      const bound = v > 0 ? range.max[i]! : range.min[i]!;
      const room = Math.max(0, v > 0 ? bound - goal : goal - bound);
      const kept = rangedSpeed(Math.abs(d), Math.abs(v), room, this.omega);
      // A plain 0 when lowered to nothing, never −0.
      this.v[i] = kept === 0 ? 0 : Math.sign(v) * kept;
      return;
    }
    // Moving toward it: no faster than a launch from here.
    if (Math.abs(v) > Math.abs(limit)) this.v[i] = limit;
  }

  setTarget(target: Animatable): void {
    this.check(target, "the target");
    writeComponents(target, this.goal);
    for (let i = 0; i < this.x.length; i++) this.rule(i, true);
    this.updateSettled();
  }

  setVelocity(velocity: Animatable): void {
    this.check(velocity, "the velocity");
    writeComponents(velocity, this.v);
    for (let i = 0; i < this.x.length; i++) this.rule(i, false);
    this.updateSettled();
  }

  configure(config: SettleConfig<Animatable>): void {
    // Everything is checked before anything changes.
    const range = config.within === undefined ? this.range : config.within === null ? null : readRange(this, config.within);
    const omega = config.omega === undefined ? this.omega : positive("omega", config.omega);
    const restDelta = config.restDelta === undefined ? this.restDelta : positive("restDelta", config.restDelta);
    this.omega = omega;
    this.restDelta = restDelta;
    this.range = range;
    for (let i = 0; i < this.x.length; i++) this.rule(i, false);
  }

  protected begin(t: number): void {
    this.e = Math.exp(-this.omega * t);
    // At rest when every component is within restDelta and no faster than a launch from there would be.
    this.restSpeed = this.omega * this.restDelta * 1.000001;
  }

  protected advance(d0: number, v0: number, t: number, out: Float64Array): void {
    criticalStep(this.omega, this.e, d0, v0, t, out);
  }

  protected rests(i: number, d: number, v: number): boolean {
    // Within a few float steps of the goal counts as arrived too: a restDelta finer than that would never be met.
    const near = Math.max(this.restDelta, 4 * Number.EPSILON * Math.abs(this.goal[i]!));
    return !(Math.abs(d) > near || Math.abs(v) > Math.max(this.restSpeed, this.omega * near));
  }
}

/**
 * Move a settle's value and target together by `by` (the same shape), keeping its velocity and whether it is at rest:
 * the same motion, written from another origin. Internal to the library (not in `values/`'s index): the layout
 * motion's `rebase` uses it. A range ({@link SettleConfig.within}) is not moved: a caller with one moves it itself
 * (the layout motion's settles have none).
 */
export function translateSettle<T extends Animatable>(settle: Settle<T>, by: T): void {
  (settle as unknown as SettleAnimator).translate(by);
}

/**
 * A settle starting at rest on `initial` (a number, a vector, a point or a
 * rect; targets, velocities and a range must have the same shape). See
 * {@link Settle}.
 */
export function createSettle<T extends Animatable>(initial: T, config: SettleConfig<Widen<T>> = {}): Settle<Widen<T>> {
  return new SettleAnimator(initial, config) as unknown as Settle<Widen<T>>;
}
