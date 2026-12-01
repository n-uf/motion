# 0017: The release velocity is motion's, and a settle can be kept within a range

*In progress: built on a branch, not yet on `live/motion`.*

A gesture that ends in a throw hands on one number, the release velocity, read by one rule in motion from the
gesture's own samples. A settle that takes that velocity can be kept within a range: the velocity is lowered just
enough for the value to stop before the bound, so it never leaves while the value and the target are inside.

## Context

A paged swipe ended with an outcome and a time, not with how fast it was moving. A host that settled its page from the
finger measured that speed itself, from a record of the frames it drew. It also worked out, from the settle's curve,
how much of that speed it could pass on without the page going past either end of its strip. Both are motion's
concerns: the speed of a pointer's path over time, and a rule on a settle's velocity. A host that copies them gets them
slightly wrong in its own way. Two timestamps a fraction of a millisecond apart read as a very fast flick. A swipe that
something else took over still threw the page with the speed it had before.

What was weighed:

- **One estimate of speed, or two.** The landing model already has one, the hand speed. It is a speed along a 2-D path,
  unsigned, used to judge fast or slow, and it is allowed to be unknown. The release velocity is a velocity along one
  axis, signed, used to carry on, and it must always be a number. A hand that turns back in the last 30 ms has a long
  path and a short displacement, so the two differ on purpose. Two estimates were kept. They share how sample times are
  read (one internal module: a stamp under 1 ms past the newest is the same sample, an earlier one is left out). One
  property ties them: on straight steady motion they read the same size. The hand speed's restart after a clock that
  stepped back is not shared: a drag can last minutes and must read again, while a swipe lasts a fraction of a second.
  An end stamped before the newest sample reads 0.
- **Where a host's drawing goes.** A host may draw the page as some curve of the travel (it follows the finger up to a
  point, then gives way). Motion could take that curve, in the machine's config or as a parameter of the estimator. It
  does neither. The estimator reads only the sample times to decide which samples count, so a host maps its samples'
  travel through its curve and calls the same function. Motion owns the rule; the host owns its map.
- **Units.** The swipe's speeds are px per ms (`peak`, `commitVelocity`), and an animator's velocity is per second. The
  release velocity sits beside `peak` and is compared with the same numbers, so it is px per ms. The factor of 1000 is
  written where the two modules meet.
- **A swipe that gives way** (`block`, `scrolled`, `cancel`) carries no time, so the rest rule can't be judged there, and
  the pointer is no longer the swipe's. It carries 0 and no samples.
- **A range on a settle: lower the speed, or stop at a wall.** A wall is a different feel: the value would hit the bound
  and stop. Lowering the speed keeps the settle's own curve, which tops out at the bound. A spring passes its target by
  design, so the range is the settle's alone.

## Decision

**The release velocity** is `releaseVelocity(samples, endedAt, { lookback, rest })`, in px per ms, signed like the
samples' travel (the window is named `lookback`: motion's core never names the host's `window`):

- **Which samples count.** A sample whose time or travel is not a finite number doesn't count; nor does one stamped
  earlier than the newest kept, or under 1 ms past it. Of the rest, those at most `lookback` ms (default 50) older than
  the newest count, at most the newest 64.
- **When it is 0.** With fewer than two samples, when the end is more than `rest` ms (default 100) after the newest
  sample, or when the end is stamped before it.
- **Otherwise** it is the travel from the oldest sample counted to the newest, over the time between them, read over
  16 ms at least.

The paged swipe records every tracked sample (every way into tracking builds its state in one place), and `settling`
carries `releaseVelocity`: the function on the state's own `samples` at `ended`, with `releaseWindow` and `flickRest`.
A give-way carries 0 and no samples. Both fields are optional so that states written by hand compile. The reducer always
sets them, and they become required at the next breaking release.

**A settle's range** is `within: { min, max }` in its config, per component, in the value's shape. It limits how far a
set velocity can carry the value: with the value and the target inside, the value never leaves.

- **A speed away from the target** is lowered to the largest one whose peak lies at most the room less a margin. The
  room is the distance from the target to the bound on the velocity's side. The speed is found by bisection on the
  curve's peak, which grows steadily with the speed.
- **It is 0** when the value is already at the bound or past it.
- **Unchanged:** an open side (±Infinity) lowers nothing; a speed toward the target, a new target and reduced motion
  are as before; a target outside is still reached.
- **`configure`** applies the rule again. Clearing the range doesn't give back a speed it lowered.
- **Its type:** `SettleConfig<T = never>`, so a plain `SettleConfig` has no range.

**Every settle** takes a velocity that is not a finite number as 0.

## Consequences

- **A host passes one number on.**
  `value.set(target, { velocity: -state.releaseVelocity * 1000 })` for a page drawn at `-travel`, on a `settleValue`
  with `within` set to the page's two ends. A host that draws a curve of the travel maps its `samples` first.
- **What changes compared with measuring frames in the host:**
  - a flick with three or more samples in the window reads the same;
  - two samples a fraction of a millisecond apart are one sample;
  - a window shorter than 16 ms reads at most half as fast;
  - a swipe that gives way starts its settle from rest.
- **The range's margin:** without it, a frame that lands exactly at the peak can draw the value one ulp past the bound.
- **Tests:** `test/paged-swipe-release.test.ts` and `test/settle-range.test.ts`.
  - An oracle and a reference are written from these rules.
  - Frozen 26.11.64 copies of the reducer and the settle guard that nothing else changed.
  - Mutants (eight estimators, six range rules) each fail at least one property.
  - `test/settle-config.types.ts` pins that code written before compiles.

## Date

2026-12-01 (the release after 26.11.64).
