/**
 * Compile-time checks (run by `typecheck`, through tsconfig.test.json): the range on a settle and the release fields on
 * the paged swipe are additions. Code written before them compiles as it did; a range has the value's shape.
 */
import type { FrameLoop } from "../src/clock";
import { PAGED_SWIPE_DEFAULTS, type PagedSwipeConfig, type PagedSwipeState } from "../src/gestures";
import { anchoredMorph } from "../src/layout";
import { createSettle, settleValue, type SettleConfig } from "../src/values";

export function settleConfigChecks(loop: FrameLoop): void {
  // A plain config, stored in a variable, passes to a settle of every shape, to `settleValue`, `anchoredMorph` and `configure`.
  const plain: SettleConfig = { omega: 3, restDelta: 0.5 };
  createSettle(0, plain);
  createSettle({ x: 0, y: 0 }, plain);
  createSettle({ x: 0, y: 0, width: 10, height: 10 }, plain);
  createSettle([0, 0, 0], plain);
  settleValue(loop, 0, plain);
  settleValue(loop, { x: 0, y: 0, width: 10, height: 10 }, { ...plain, reducedMotion: true });
  anchoredMorph({ width: 10, height: 10 }, { x: 0, y: 0 }, plain);
  createSettle(0).configure(plain);
  createSettle({ x: 0, y: 0 }).configure(plain);

  // A config of the value's shape carries a range.
  const ranged: SettleConfig<number> = { within: { min: -400, max: 0 } };
  createSettle(0, ranged).configure({ within: null });
  createSettle({ x: 0, y: 0 }, { within: { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } } });
  settleValue(loop, 0, { within: { min: -1, max: 1 }, reducedMotion: true });
  const within: { readonly min: number; readonly max: number } | null = createSettle(0, ranged).within;

  // @ts-expect-error a plain SettleConfig has no range
  const noRange: SettleConfig = { within: { min: 0, max: 1 } };
  // @ts-expect-error a rect settle's range is rects
  createSettle({ x: 0, y: 0, width: 10, height: 10 }, { within: { min: 0, max: 1 } });

  // States and configs written before the release fields still compile.
  const settling: PagedSwipeState = {
    phase: "settling",
    context: { hasPrev: true, hasNext: true, size: null, blocked: false },
    input: "touch",
    outcome: "cancel",
    ended: 0,
    lastWheel: 0,
    progress: 0,
    target: null,
  };
  const { releaseWindow: _releaseWindow, ...before } = PAGED_SWIPE_DEFAULTS;
  const config: PagedSwipeConfig = before;
  void [within, noRange, settling, config];
}
