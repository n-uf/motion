/**
 * `@n-uf/motion`: the host-free motion core in one import: the clock port and
 * the frame loop (`/clock`, without the fake clock), springs, tweens and the
 * settle curve (`/values`, without `shapeEquals`), layout motion (`/layout`),
 * the shapes, and signals (`/signals`) for a host that wants them. No DOM, no
 * framework, no globals: the host passes a clock in. Four entries live on
 * their own: `@n-uf/motion/gestures` (the recognizer and timed machines),
 * `@n-uf/motion/drag` (the drag intent and the landing model),
 * `@n-uf/motion/testing` (frame-sampled checks of the motion rules, and the
 * fake clock) and `@n-uf/motion/browser` (everything that touches a host: the
 * browser clock and the DOM writers).
 *
 * See docs/motion.md, "The root entry" (and "Parts and how they fit").
 */
export {
  createFrameCoalescer,
  createFrameLoop,
  PHASES,
  type ClockPort,
  type CoalescerOptions,
  type FrameCoalescer,
  type FrameInfo,
  type FrameLoop,
  type FrameLoopOptions,
  type FrameSource,
  type FrameStats,
  type FrameTask,
  type Phase,
  type RepeatingTask,
  type ScheduleOptions,
  type TimerSource,
} from "./src/clock";
export * from "./src/signals";
export {
  createSettle,
  createSpring,
  createTween,
  cubicBezier,
  ease,
  easeIn,
  easeInOut,
  easeInOutCubic,
  easeOut,
  easeOutCubic,
  linear,
  motionValue,
  popIn,
  resolveSpring,
  reveal,
  SETTLE_DEFAULTS,
  SETTLE_TEMPO,
  settleValue,
  SPRING_DEFAULTS,
  springStep,
  springValue,
  tweenValue,
  type Animator,
  type AnimatorValue,
  type Easing,
  type MotionOptions,
  type MotionValue,
  type PopIn,
  type RevealFrame,
  type SetOptions,
  type Settle,
  type SettleConfig,
  type SettleRange,
  type Spring,
  type SpringConfig,
  type SpringParams,
  type SpringState,
  type Tween,
  type TweenConfig,
} from "./src/values";
export * from "./src/layout";
export type { Animatable, Point, Rect, Vector, Widen } from "./src/shapes";
export type { ModifierKey } from "./src/keys";
