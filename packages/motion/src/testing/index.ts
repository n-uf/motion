/**
 * `@n-uf/motion/testing`: frame-sampled checks of the motion rules, for unit
 * tests on the fake clock and for browser specs, and the fake clock itself
 * (also in `/clock`).
 *
 * See docs/motion.md, "Testing checks".
 */
export { createFakeClock } from "../clock";
export type { FakeClock, FakeClockOptions } from "../clock";
export {
  checkContentScale,
  checkHeld,
  checkMonotonic,
  checkNoJumps,
  checkNoOvershoot,
  checkTempo,
} from "./checks";
export type { CheckResult, HeldSample, RectSample, ScaleSample, TargetSample, TempoResult } from "./checks";
