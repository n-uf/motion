/**
 * What wins over the plain pick: a spring-loaded target (`arm: "dwell"`) once the pointer has dwelt in it, and a held key
 * (docs/motion.md, "Drag intent": Spring-loading; Keys win over geometry).
 */
import { isHeld } from "../../keys";
import type { Point } from "../../shapes";
import { distanceTo, inLiftZone } from "../kinematics";
import { inZone, targetAt, within } from "./pick";
import type { Forced, IntentState, Look } from "./state";
import type { DragKeys, DragTarget } from "./types";

/** An armed target as it acts: its zone is `armedHit` (the magnet) when it has one. */
export const asArmed = <T extends DragTarget>(x: T): T => {
  if (!x.armedHit) return x;
  const { hits: _pieces, ...rest } = x;
  return { ...rest, hit: x.armedHit } as T;
};
/** The targets as they act now: a spring-loaded one only once armed, in its armed zone. */
export const acting = <T extends DragTarget>(s: IntentState<T>, targets: readonly T[]): T[] =>
  targets.filter((x) => x.arm !== "dwell" || x.id === s.armedId).map((x) => (x.id === s.armedId ? asArmed(x) : x));

/**
 * The target a held key picks at `p`: the float key the `free` target, the arm key the nearest spring-loaded one.
 * The float key chooses the float over the other targets, not over refusals or outside the window: where the pick at
 * `p` (`has`: a target with a place there, or a refusal) is a refusal, it picks nothing and says which refusal;
 * outside the float's `bounds` (a pointer clamped onto the window's edge) it picks nothing. The arm key's drop lands
 * on the spring-loaded target, not where the pointer is, so neither applies to it.
 */
export function forcedBy<T extends DragTarget>(s: IntentState<T>, keys: DragKeys | undefined, p: Point, targets: readonly T[], has: (x: T) => boolean): Forced<T> | null {
  const m = s.tuning.modifiers;
  if (!m.on || !keys) return null;
  if (isHeld(keys, m.floatKey)) {
    const f = targets.find((x) => x.free);
    if (!f) return null;
    const under = targetAt(acting(s, targets).filter((x) => inZone(x, p) && has(x)), p);
    if (under?.refuse === true) return { kind: "float", target: null, refused: under };
    return { kind: "float", target: within(f.bounds, p) ? f : null, refused: null };
  }
  if (!isHeld(keys, m.armKey)) return null;
  let best: T | null = null;
  let bestD = Infinity;
  for (const x of targets) {
    if (x.arm !== "dwell") continue;
    const d = distanceTo(asArmed(x).hit, p);
    if (d < bestD) {
      best = x;
      bestD = d;
    }
  }
  return best ? { kind: "armed", target: asArmed(best), refused: null } : null;
}

/**
 * Spring-loading, one sample on: the armed target holds while the pointer is in its armed zone, and a target the pointer
 * dwells in arms once it has held `armAfter`. A held key wins over both. Home doesn't gate it: a strip that overlaps the
 * item's own place still arms by dwell. Returns the target dwelt on and whether one armed now.
 */
export function springLoad<T extends DragTarget>(s: IntentState<T>, look: Look<T>): { readonly arming: T | null; readonly armedNow: boolean } {
  const { p, t, given, forced, live } = look;
  if (s.armedId !== null) {
    const was = given.find((x) => x.id === s.armedId);
    if (!was || forced || !inZone(asArmed(was), p) || !live(was)) s.armedId = null;
  }
  // A spring-loaded target arms only after the pointer has entered it: one it has been outside of during the drag.
  for (const x of given) if (x.arm === "dwell" && !inZone(x, p)) s.wasOutside.add(x.id);
  // Inside the lift zone nothing arms by dwell ("changed my mind"); the arm key still forces the nearest one.
  s.liftAt ??= { x: p.x, y: p.y };
  const dwelling =
    forced || inLiftZone(p, s.liftAt, s.tuning.liftZone) ? null : targetAt(given.filter((x) => x.arm === "dwell" && x.id !== s.armedId && s.wasOutside.has(x.id) && inZone(x, p) && live(x)), p);
  if (!dwelling || s.armedId !== null) {
    s.armingId = null;
    return { arming: null, armedNow: false };
  }
  if (s.armingId !== dwelling.id) {
    s.armingId = dwelling.id;
    s.armingSince = t;
  }
  if (t - s.armingSince >= s.tuning.armAfter) {
    s.armedId = dwelling.id;
    s.armingId = null;
    return { arming: null, armedNow: true };
  }
  return { arming: dwelling, armedNow: false };
}
